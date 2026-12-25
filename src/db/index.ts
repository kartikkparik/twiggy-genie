import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { config } from '@/lib/config';
import { SCHEMA_SQL } from './schema';
import { seedDatabase } from './seed';

// Minimal database interface shared by PGlite and node-postgres.
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
  driver: 'pglite' | 'pg';
  /** Run fn inside a single transaction on this database. Rolls back on throw. */
  transaction<T>(fn: (txDb: Db) => Promise<T>): Promise<T>;
}

async function createDb(): Promise<Db> {
  const url = config.databaseUrl;

  if (config.isProduction && !url) {
    throw new Error('DATABASE_URL is required in production. Refusing to fall back to in-memory PGlite.');
  }

  if (url) {
    // Production / external Postgres (Neon, Supabase, local Postgres).
    const needsSsl = /sslmode=require|neon\.tech|supabase\.co/i.test(url);
    // SSL is set explicitly below. Removing sslmode from the URL stops
    // pg-connection-string from logging a warning on every cold start.
    let connectionString = url;
    if (needsSsl) {
      try {
        const parsed = new URL(url);
        parsed.searchParams.delete('sslmode');
        connectionString = parsed.toString();
      } catch {
        // Keep the original URL if it cannot be parsed.
      }
    }
    const pool = new Pool({
      connectionString,
      ssl: needsSsl ? { rejectUnauthorized: true } : undefined,
      max: 5,
      // Serverless functions must be able to exit once the response is sent.
      // Without this, idle Neon connections keep the invocation open until
      // Vercel's 300s timeout and show up as runtime timeout errors in logs.
      allowExitOnIdle: true,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
    });
    const db: Db = {
      driver: 'pg',
      async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
        const res = await pool.query(sql, params as never[]);
        return res.rows as T[];
      },
      async one<T>(sql: string, params: unknown[] = []): Promise<T | null> {
        const rows = await db.query<T>(sql, params);
        return rows[0] ?? null;
      },
      async exec(sql: string): Promise<void> {
        await pool.query(sql);
      },
      async close(): Promise<void> {
        await pool.end();
      },
      async transaction<T>(fn: (txDb: Db) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        const txDb: Db = {
          driver: 'pg',
          async query<T2>(sql: string, params: unknown[] = []): Promise<T2[]> {
            const res = await client.query(sql, params as never[]);
            return res.rows as T2[];
          },
          async one<T2>(sql: string, params: unknown[] = []): Promise<T2 | null> {
            const rows = await txDb.query<T2>(sql, params);
            return rows[0] ?? null;
          },
          async exec(sql: string): Promise<void> {
            await client.query(sql);
          },
          async close(): Promise<void> {
            // no-op: client lifecycle managed by transaction
          },
          async transaction<T2>(inner: (d: Db) => Promise<T2>): Promise<T2> {
            // nested: reuse same client via a savepoint-less nested transaction
            return inner(txDb);
          },
        };
        try {
          await client.query('BEGIN');
          const result = await fn(txDb);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          try {
            await client.query('ROLLBACK');
          } catch {
            // ignore rollback errors
          }
          throw err;
        } finally {
          client.release();
        }
      },
    };
    await migrateAndSeed(db);
    return db;
  }

  // Embedded PGlite: zero setup for local development and tests.
  const dataDir = config.pglitePath;
  if (dataDir !== 'memory://' && !dataDir.startsWith('memory')) {
    const parent = path.dirname(path.resolve(process.cwd(), dataDir));
    fs.mkdirSync(parent, { recursive: true });
  }
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  const db: Db = {
    driver: 'pglite',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await pg.query(sql, params);
      return res.rows as T[];
    },
    async one<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const rows = await db.query<T>(sql, params);
      return rows[0] ?? null;
    },
    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },
    async close(): Promise<void> {
      await pg.close();
    },
    async transaction<T>(fn: (txDb: Db) => Promise<T>): Promise<T> {
      // PGlite is single-connection; reuse the same handle.
      await pg.exec('BEGIN');
      try {
        const result = await fn(db);
        await pg.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          await pg.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    },
  };
  await migrateAndSeed(db);
  return db;
}

async function migrateAndSeed(db: Db): Promise<void> {
  // Existing databases from before email verification need the new column.
  // Check before SCHEMA_SQL runs so fresh databases take the simple path.
  const hadVerifiedColumn = await db.one(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'email_verified_at'`,
  );
  await db.exec(SCHEMA_SQL);
  if (!hadVerifiedColumn) {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
      UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL;
    `);
  }
  // Ensure confirmations.address exists on databases created before address binding.
  await db.exec('ALTER TABLE confirmations ADD COLUMN IF NOT EXISTS address text;');
  await db.exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;');
  if (!config.autoSeed) return;
  const row = await db.one<{ count: string | number }>('SELECT count(*)::int AS count FROM restaurants');
  if (Number(row?.count ?? 0) === 0) {
    await seedDatabase(db);
  }
}

// Cache on globalThis so Next.js hot reload does not open a new database.
const g = globalThis as unknown as { __twiggyDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__twiggyDb) {
    g.__twiggyDb = createDb().catch((err) => {
      g.__twiggyDb = undefined;
      throw err;
    });
  }
  return g.__twiggyDb;
}

/** Used by tests and scripts to force a fresh connection with current env. */
export async function resetDb(): Promise<void> {
  if (g.__twiggyDb) {
    try {
      const db = await g.__twiggyDb;
      await db.close();
    } catch {
      // ignore
    }
  }
  g.__twiggyDb = undefined;
}
