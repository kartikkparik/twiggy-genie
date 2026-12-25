import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Db } from '@/db';
import { hashPassword, verifyPassword } from '@/auth/password';
import { canonicalCity } from '@/lib/cities';
import { ToolError } from '@/lib/errors';
import { Diet, DietSchema, normalizeAllergens, Allergen } from '@/lib/guardrails';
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
  email: string;
  password: string;
  name?: string;
  profile?: ProfileInput;
}

export const SignupSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().max(100).optional(),
  profile: ProfileInputSchema.optional(),
});

export const LoginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

export async function createUser(
  db: Db,
  input: { email: string; password: string; name?: string; profile?: ProfileInput },
): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const existing = await db.one('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) throw new ToolError('INVALID_INPUT', 'An account with this email already exists.');

  const id = `u_${randomUUID()}`;
  const passwordHash = await hashPassword(input.password);
  await db.query('INSERT INTO users (id, email, password_hash, name) VALUES ($1,$2,$3,$4)', [
    id,
    email,
    passwordHash,
    input.name?.trim() || email.split('@')[0],
  ]);
  const p = input.profile ?? {};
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
    name: input.name?.trim() || email.split('@')[0],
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

export async function verifyLogin(db: Db, email: string, password: string): Promise<string | null> {
  const row = await db.one<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE email = $1',
    [email.trim().toLowerCase()],
  );
  if (!row) {
    // Small constant-ish delay to avoid obvious user enumeration timing.
    await verifyPassword(password, 'scrypt:00:00');
    return null;
  }
  const ok = await verifyPassword(password, row.password_hash);
  return ok ? row.id : null;
}

export async function getUser(db: Db, userId: string): Promise<PublicUser | null> {
  const user = await db.one<{ id: string; email: string; name: string }>(
    'SELECT id, email, name FROM users WHERE id = $1',
    [userId],
  );
  if (!user) return null;
  const profile = await getProfile(db, userId);
  const { user_id: _ignored, ...publicProfile } = profile;
  return { ...user, profile: publicProfile };
}

// ---------------------------------------------------------------------------
// API tokens (used as MCP bearer tokens)
// ---------------------------------------------------------------------------

export async function createApiToken(db: Db, userId: string, label = 'mcp'): Promise<string> {
  const token = `tgp_${randomBytes(32).toString('base64url')}`;
  await db.query('INSERT INTO api_tokens (id, user_id, token_hash, label) VALUES ($1,$2,$3,$4)', [
    `tok_${randomUUID()}`,
    userId,
    hashToken(token),
    label,
  ]);
  return token;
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
  await db.query('INSERT INTO users (id, email, password_hash, name) VALUES ($1,$2,$3,$4)', [
    id,
    email,
    passwordHash,
    'Eval User',
  ]);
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
