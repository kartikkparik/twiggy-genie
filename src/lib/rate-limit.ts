import { getDb } from '@/db';
import { config } from './config';

// Fixed-window rate limiter.
//
// Primary storage is the shared Postgres database (Neon in production, PGlite
// in tests/dev): an atomic upsert on (bucket_key, window_start) gives correct
// counts across serverless instances. When the database is unavailable or the
// limiter is disabled, we fall back to a per-process in-memory map so that a
// storage outage never turns into a denial of service for legitimate users.

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export interface RateResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function memoryRateLimit(key: string, limit: number, windowMs: number): RateResult {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, remaining: limit - bucket.count, retryAfterSeconds: 0 };
}

export async function rateLimit(key: string, limit: number, windowMs = 60_000): Promise<RateResult> {
  if (!config.rateLimitEnabled) return { allowed: true, remaining: limit, retryAfterSeconds: 0 };

  const bucketKey = `${key}|${windowMs}`;
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const expiresAt = windowStart + windowMs;

  try {
    const db = await getDb();
    const rows = await db.query<{ count: number | string; expires_at: string | Date }>(
      `INSERT INTO rate_limit_buckets (bucket_key, window_start, count, expires_at)
       VALUES ($1, $2, 1, $3)
       ON CONFLICT (bucket_key, window_start)
       DO UPDATE SET count = rate_limit_buckets.count + 1
       RETURNING count, expires_at`,
      [bucketKey, new Date(windowStart), new Date(expiresAt)],
    );
    const row = rows[0];
    const count = Number(row?.count ?? 1);
    const resetAt = new Date(row?.expires_at ?? expiresAt).getTime();
    if (count > limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
    }
    return { allowed: true, remaining: Math.max(0, limit - count), retryAfterSeconds: 0 };
  } catch {
    // Storage unavailable: fall back to per-process memory so we never hard-fail
    // legitimate users, while still limiting abuse on this instance.
    return memoryRateLimit(bucketKey, limit, windowMs);
  }
}

export async function resetRateLimits(): Promise<void> {
  buckets.clear();
  try {
    const db = await getDb();
    await db.query('DELETE FROM rate_limit_buckets');
  } catch {
    // ignore: best-effort cleanup for tests/dev
  }
}

// Occasional cleanup so the table does not grow without bound.
if (typeof setInterval === 'function') {
  const timer = setInterval(() => {
    const cutoff = new Date(Date.now());
    // Fire and forget; errors are ignored.
    void (async () => {
      try {
        const db = await getDb();
        await db.query('DELETE FROM rate_limit_buckets WHERE expires_at < $1', [cutoff]);
      } catch {
        // ignore
      }
    })();
  }, 5 * 60_000);
  if (typeof timer === 'object' && 'unref' in timer) timer.unref();
}