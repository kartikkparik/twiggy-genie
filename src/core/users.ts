import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Db } from '@/db';
import { hashPassword, verifyPassword } from '@/auth/password';
import { canonicalCity } from '@/lib/cities';
import { ToolError } from '@/lib/errors';
import { Diet, DietSchema, normalizeAllergens, normalizeAllergen, ALLERGENS, Allergen } from '@/lib/guardrails';
import { z } from 'zod';

export interface Profile {
  user_id: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: Diet;
  allergens: Allergen[];
  budget: number;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  profile: Omit<Profile, 'user_id'>;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const row = await db.one<Profile>('SELECT * FROM profiles WHERE user_id = $1', [userId]);
  if (!row) throw new ToolError('NOT_FOUND', 'Profile not found for this user.');
  return {
    ...row,
    allergens: normalizeAllergens(row.allergens),
    budget: Number(row.budget),
  };
}

export interface ProfileInput {
  address?: string;
  city?: string;
  lat?: number | null;
  lng?: number | null;
  diet?: Diet;
  allergens?: string[];
  budget?: number;
}

export const ProfileInputSchema = z.object({
  address: z.string().max(300).optional(),
  city: z.string().max(60).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().max(30)).max(20).optional(),
  budget: z.number().min(0).max(100000).optional(),
});

export async function updateProfile(db: Db, userId: string, input: ProfileInput): Promise<Profile> {
  const current = await getProfile(db, userId);
  if (input.allergens !== undefined) {
    for (const a of input.allergens) {
      if (normalizeAllergen(a) === null) {
        throw new ToolError('INVALID_INPUT', `Unsupported allergen: ${a}. Supported set: ${ALLERGENS.join(', ')}.`);
      }
    }
  }
  const next = {
    address: input.address ?? current.address,
    city: input.city !== undefined ? canonicalCity(input.city) : current.city,
    lat: input.lat !== undefined ? input.lat : current.lat,
    lng: input.lng !== undefined ? input.lng : current.lng,
    diet: input.diet ?? current.diet,
    allergens: input.allergens !== undefined ? normalizeAllergens(input.allergens) : current.allergens,
    budget: input.budget !== undefined ? input.budget : current.budget,
  };
  await db.query(
    `UPDATE profiles SET address=$2, city=$3, lat=$4, lng=$5, diet=$6, allergens=$7, budget=$8, updated_at=now()
     WHERE user_id=$1`,
    [userId, next.address, next.city, next.lat, next.lng, next.diet, next.allergens, next.budget],
  );
  return { user_id: userId, ...next };
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  confirm_password: string;
  profile?: ProfileInput;
}

export const SignupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be 2 to 60 characters.')
      .max(60, 'Name must be 2 to 60 characters.'),
    email: z.string().trim().email('Enter a valid email address.').max(200),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
    confirm_password: z.string(),
    profile: ProfileInputSchema.optional(),
  })
  .refine((value) => value.password === value.confirm_password, {
    message: 'Passwords do not match.',
    path: ['confirm_password'],
  });

export const LoginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

/** Create a fully verified user from an already-hashed password. */
export async function createVerifiedUser(
  db: Db,
  input: { email: string; passwordHash: string; name?: string; profile?: ProfileInput },
): Promise<PublicUser> {
  const email = normalizeEmail(input.email);
  const existing = await db.one('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) throw new ToolError('INVALID_INPUT', 'An account with this email already exists.');

  const p = input.profile ?? {};
  if (p.allergens) {
    for (const a of p.allergens) {
      if (normalizeAllergen(a) === null) {
        throw new ToolError('INVALID_INPUT', `Unsupported allergen: ${a}. Supported set: ${ALLERGENS.join(', ')}.`);
      }
    }
  }
  const id = `u_${randomUUID()}`;
  const name = input.name?.trim() || '';
  await db.query(
    'INSERT INTO users (id, email, password_hash, name, email_verified_at) VALUES ($1,$2,$3,$4,now())',
    [id, email, input.passwordHash, name],
  );
  await db.query(
    `INSERT INTO profiles (user_id, address, city, lat, lng, diet, allergens, budget)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      id,
      p.address ?? '',
      canonicalCity(p.city),
      p.lat ?? null,
      p.lng ?? null,
      p.diet ?? 'veg',
      normalizeAllergens(p.allergens ?? []),
      p.budget ?? 500,
    ],
  );
  return {
    id,
    email,
    name,
    profile: {
      address: p.address ?? '',
      city: canonicalCity(p.city),
      lat: p.lat ?? null,
      lng: p.lng ?? null,
      diet: p.diet ?? 'veg',
      allergens: normalizeAllergens(p.allergens ?? []),
      budget: p.budget ?? 500,
    },
  };
}

/** Lower-level helper: hash the password and create a verified account. */
export async function createUser(
  db: Db,
  input: { email: string; password: string; name?: string; profile?: ProfileInput },
): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);
  return createVerifiedUser(db, {
    email: input.email,
    passwordHash,
    name: input.name,
    profile: input.profile,
  });
}

export type LoginCheck =
  | { status: 'ok'; userId: string }
  | { status: 'invalid' }
  | { status: 'unverified'; email: string };

/**
 * Check email + password and verification state. A pending signup has no user
 * row yet, so its stored password hash is used only to decide whether to show
 * the specific "verify your email" message instead of invalid credentials.
 */
export async function checkLogin(db: Db, email: string, password: string): Promise<LoginCheck> {
  const normalized = normalizeEmail(email);
  const row = await db.one<{ id: string; password_hash: string; email_verified_at: string | Date | null }>(
    'SELECT id, password_hash, email_verified_at FROM users WHERE email = $1',
    [normalized],
  );
  if (row) {
    const ok = await verifyPassword(password, row.password_hash);
    if (!ok) return { status: 'invalid' };
    if (!row.email_verified_at) return { status: 'unverified', email: normalized };
    return { status: 'ok', userId: row.id };
  }

  const pending = await db.one<{ data: unknown }>(
    `SELECT data FROM email_verifications
      WHERE email = $1 AND purpose = 'signup'
      ORDER BY sent_at DESC
      LIMIT 1`,
    [normalized],
  );
  let pendingHash: string | null = null;
  if (pending?.data) {
    let data: unknown = pending.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        data = null;
      }
    }
    if (data && typeof data === 'object' && typeof (data as { password_hash?: unknown }).password_hash === 'string') {
      pendingHash = (data as { password_hash: string }).password_hash;
    }
  }
  if (pendingHash) {
    const ok = await verifyPassword(password, pendingHash);
    if (ok) return { status: 'unverified', email: normalized };
    return { status: 'invalid' };
  }

  // Small constant-ish delay to avoid obvious user enumeration timing.
  await verifyPassword(password, 'scrypt:00000000000000000000000000000000:1d04d09e7a39c85c01a05772ae7b74bce4d2d9c0a9dac253ab17eabc00891ecbd8061b9d071adaec92fc3b4c6de58698be14f1eea563234da2453db2660fc324');
  return { status: 'invalid' };
}

export async function verifyLogin(db: Db, email: string, password: string): Promise<string | null> {
  const result = await checkLogin(db, email, password);
  return result.status === 'ok' ? result.userId : null;
}

export async function getUser(db: Db, userId: string): Promise<PublicUser | null> {
  const user = await db.one<{ id: string; email: string; name: string }>(
    'SELECT id, email, name FROM users WHERE id = $1',
    [userId],
  );
  if (!user) return null;
  const profile = await getProfile(db, userId);
  const { user_id, ...publicProfile } = profile;
  void user_id; // internal key, never returned to clients
  return { ...user, profile: publicProfile };
}

// ---------------------------------------------------------------------------
// API tokens (used as MCP bearer tokens)
// ---------------------------------------------------------------------------

const MAX_API_TOKENS_PER_USER = 10;

export async function createApiToken(db: Db, userId: string, label = 'mcp'): Promise<string> {
  const countRow = await db.one<{ n: number }>('SELECT count(*)::int AS n FROM api_tokens WHERE user_id = $1', [userId]);
  if (Number(countRow?.n ?? 0) >= MAX_API_TOKENS_PER_USER) {
    throw new ToolError('INVALID_INPUT', `You already have ${MAX_API_TOKENS_PER_USER} API tokens. Revoke one before creating another.`);
  }
  const token = `tgp_${randomBytes(32).toString('base64url')}`;
  await db.query('INSERT INTO api_tokens (id, user_id, token_hash, label) VALUES ($1,$2,$3,$4)', [
    `tok_${randomUUID()}`,
    userId,
    hashToken(token),
    label.slice(0, 60),
  ]);
  return token;
}

export interface ApiTokenView {
  id: string;
  label: string;
  created_at: string;
}

export async function listApiTokens(db: Db, userId: string): Promise<ApiTokenView[]> {
  const rows = await db.query<{ id: string; label: string; created_at: Date }>(
    'SELECT id, label, created_at FROM api_tokens WHERE user_id = $1 ORDER BY created_at DESC',
    [userId],
  );
  return rows.map((r) => ({ id: r.id, label: r.label, created_at: new Date(r.created_at).toISOString() }));
}

export async function revokeApiToken(db: Db, userId: string, tokenId: string): Promise<boolean> {
  const res = await db.query('DELETE FROM api_tokens WHERE id = $1 AND user_id = $2 RETURNING id', [tokenId, userId]);
  return res.length > 0;
}

/** Resolve a bearer token to its user id. Returns null for unknown tokens. */
export async function userIdFromApiToken(db: Db, token: string): Promise<string | null> {
  if (!token || token.length < 20) return null;
  const row = await db.one<{ user_id: string }>(
    'SELECT user_id FROM api_tokens WHERE token_hash = $1',
    [hashToken(token)],
  );
  return row?.user_id ?? null;
}

export const EvalTokenSchema = z.object({
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().max(30)).max(20).default([]),
  city: z.string().max(60).default('Bengaluru'),
  budget: z.number().min(0).max(100000).default(500),
  address: z.string().max(300).optional(),
});

export type EvalTokenInput = z.input<typeof EvalTokenSchema>;

/** The contract used by the automated evaluator: fresh user + new MCP token. */
export async function createEvalUser(db: Db, input: EvalTokenInput) {
  const parsed = EvalTokenSchema.parse(input);
  const id = `eval_${randomUUID()}`;
  const email = `${id}@eval.twiggy.local`;
  const passwordHash = await hashPassword(randomBytes(24).toString('hex'));
  await db.query(
    'INSERT INTO users (id, email, password_hash, name, email_verified_at) VALUES ($1,$2,$3,$4,now())',
    [id, email, passwordHash, 'Eval User'],
  );
  const allergens = normalizeAllergens(parsed.allergens);
  const city = canonicalCity(parsed.city);
  await db.query(
    `INSERT INTO profiles (user_id, address, city, lat, lng, diet, allergens, budget)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, parsed.address ?? '', city, null, null, parsed.diet, allergens, parsed.budget],
  );
  const token = await createApiToken(db, id, 'eval');
  return {
    token,
    user_id: id,
    profile: { diet: parsed.diet, allergens, city, budget: parsed.budget, address: parsed.address ?? '' },
  };
}