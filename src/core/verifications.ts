import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '@/db';
import { config } from '@/lib/config';
import { sendMail, verificationEmail } from '@/lib/email';
import { ToolError } from '@/lib/errors';
import { hashPassword } from '@/auth/password';
import { createVerifiedUser, normalizeEmail, type ProfileInput } from '@/core/users';
import { normalizeAllergen, ALLERGENS } from '@/lib/guardrails';

export const OTP_TTL_SECONDS = 600; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_SENDS_PER_HOUR = 3;
export const RESET_GENERIC_MESSAGE = 'If an account exists for this email, we sent a 6-digit code.';

export type VerificationPurpose = 'signup' | 'reset';

const emailField = z.string().trim().email('Enter a valid email address.').max(200);

export const EmailOnlySchema = z.object({
  email: emailField,
});

export const VerifyCodeSchema = z.object({
  email: emailField,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from your email.'),
});

export const ResetPasswordSchema = z
  .object({
    email: emailField,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter the 6-digit code from your email.'),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
    confirm_password: z.string(),
  })
  .refine((value) => value.password === value.confirm_password, {
    message: 'Passwords do not match.',
    path: ['confirm_password'],
  });

interface VerificationRow {
  id: string;
  email: string;
  code_hash: string;
  purpose: VerificationPurpose;
  attempts: number;
  sent_at: string | Date;
  expires_at: string | Date;
  used_at: string | Date | null;
  data: unknown;
}

interface PendingSignupData {
  name?: string;
  password_hash?: string;
  profile?: ProfileInput;
}

function parseData(raw: unknown): PendingSignupData {
  if (raw && typeof raw === 'object') return raw as PendingSignupData;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as PendingSignupData) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function generateVerificationCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** HMAC keeps the short 6-digit code safe if the database is read. */
export function hashVerificationCode(email: string, purpose: VerificationPurpose, code: string): string {
  return createHmac('sha256', config.sessionSecret)
    .update(`${purpose}:${normalizeEmail(email)}:${code.trim()}`)
    .digest('hex');
}

function codesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

async function countRecentSends(db: Db, email: string): Promise<number> {
  const row = await db.one<{ count: number | string }>(
    `SELECT count(*)::int AS count
       FROM email_verifications
      WHERE email = $1 AND sent_at > now() - interval '1 hour'`,
    [email],
  );
  return Number(row?.count ?? 0);
}

async function sendVerificationCode(
  db: Db,
  input: { email: string; purpose: VerificationPurpose; name?: string; passwordHash?: string; profile?: ProfileInput },
): Promise<{ expiresInSeconds: number }> {
  const email = normalizeEmail(input.email);
  const code = generateVerificationCode();
  const id = `ev_${randomUUID()}`;
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();
  const data: PendingSignupData =
    input.purpose === 'signup'
      ? { name: input.name, password_hash: input.passwordHash, profile: input.profile }
      : {};

  // Atomic send cap + insert: serialize per email with an advisory lock.
  await db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [email]);
    const recent = await countRecentSends(tx, email);
    if (recent >= OTP_MAX_SENDS_PER_HOUR) {
      throw new ToolError(
        'TOO_MANY_CODES',
        'Too many codes requested for this email. Please try again in an hour.',
      );
    }
    // Only the newest code for an email/purpose stays valid.
    await tx.query(
      `UPDATE email_verifications SET used_at = now()
        WHERE email = $1 AND purpose = $2 AND used_at IS NULL`,
      [email, input.purpose],
    );
    await tx.query(
      `INSERT INTO email_verifications (id, email, code_hash, purpose, attempts, sent_at, expires_at, data)
       VALUES ($1, $2, $3, $4, 0, now(), $5, $6::jsonb)`,
      [id, email, hashVerificationCode(email, input.purpose, code), input.purpose, expiresAt, JSON.stringify(data)],
    );
  });

  const content = verificationEmail(input.purpose, code, OTP_TTL_SECONDS / 60);
  try {
    await sendMail({ to: email, ...content });
  } catch (err) {
    // Do not leave a code row behind when the email could not be sent.
    await db.query('UPDATE email_verifications SET used_at = now() WHERE id = $1', [id]);
    console.error('Verification email failed:', err instanceof Error ? err.message : err);
    throw new ToolError('EMAIL_SEND_FAILED', 'We could not send the code email. Please try again.');
  }
  return { expiresInSeconds: OTP_TTL_SECONDS };
}

async function checkCode(
  db: Db,
  email: string,
  purpose: VerificationPurpose,
  rawCode: string,
): Promise<VerificationRow> {
  const code = rawCode.trim();
  if (!/^\d{6}$/.test(code)) {
    throw new ToolError('CODE_INVALID', 'Enter the 6-digit code from your email.');
  }
  const row = await db.one<VerificationRow>(
    `SELECT id, email, code_hash, purpose, attempts, sent_at, expires_at, used_at, data
       FROM email_verifications
      WHERE email = $1 AND purpose = $2
      ORDER BY sent_at DESC
      LIMIT 1`,
    [email, purpose],
  );
  if (!row) {
    throw new ToolError('CODE_INVALID', 'The code is not correct. Request a new code and try again.');
  }
  if (row.used_at) {
    throw new ToolError('CODE_USED', 'This code was already used. Request a new code.');
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    throw new ToolError('CODE_EXPIRED', 'This code has expired. Request a new code.');
  }
  if (Number(row.attempts) >= OTP_MAX_ATTEMPTS) {
    throw new ToolError('TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Request a new code.');
  }

  const expected = row.code_hash;
  const actual = hashVerificationCode(email, purpose, code);
  if (!codesMatch(expected, actual)) {
    const updated = await db.query<{ attempts: number }>(
      'UPDATE email_verifications SET attempts = attempts + 1 WHERE id = $1 AND attempts < $2 RETURNING attempts',
      [row.id, OTP_MAX_ATTEMPTS],
    );
    if (updated.length === 0) {
      throw new ToolError('TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Request a new code.');
    }
    const nextAttempts = Number(updated[0].attempts);
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      throw new ToolError('TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Request a new code.');
    }
    throw new ToolError('CODE_INVALID', 'The code is not correct. Check the 6 digits and try again.');
  }
  return row;
}

async function consumeCode(db: Db, id: string): Promise<void> {
  const rows = await db.query<{ id: string }>(
    `UPDATE email_verifications SET used_at = now()
      WHERE id = $1 AND used_at IS NULL
      RETURNING id`,
    [id],
  );
  if (rows.length === 0) {
    throw new ToolError('CODE_USED', 'This code was already used. Request a new code.');
  }
}

// ---------------------------------------------------------------------------
// Signup verification
// ---------------------------------------------------------------------------

export async function startSignup(
  db: Db,
  input: { name: string; email: string; password: string; profile?: ProfileInput },
): Promise<{ verificationRequired: true; email: string; expiresInSeconds: number }> {
  const email = normalizeEmail(input.email);
  if (input.profile?.allergens) {
    for (const a of input.profile.allergens) {
      if (normalizeAllergen(a) === null) {
        throw new ToolError('INVALID_INPUT', `Unsupported allergen: ${a}. Supported set: ${ALLERGENS.join(', ')}.`);
      }
    }
  }
  const existing = await db.one('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) {
    // Do not reveal whether the email is registered; return the same shape as a real signup.
    // Pad the response so timing does not leak registration state.
    await new Promise((resolve) => setTimeout(resolve, 150));
    return { verificationRequired: true, email, expiresInSeconds: OTP_TTL_SECONDS };
  }
  const passwordHash = await hashPassword(input.password);
  const sent = await sendVerificationCode(db, {
    email,
    purpose: 'signup',
    name: input.name.trim(),
    passwordHash,
    profile: input.profile,
  });
  return { verificationRequired: true, email, expiresInSeconds: sent.expiresInSeconds };
}

export async function verifySignupCode(
  db: Db,
  input: { email: string; code: string },
): Promise<Awaited<ReturnType<typeof createVerifiedUser>>> {
  const email = normalizeEmail(input.email);
  const row = await checkCode(db, email, 'signup', input.code);
  const existing = await db.one('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) {
    throw new ToolError('INVALID_INPUT', 'An account with this email already exists.');
  }
  const data = parseData(row.data);
  if (!data.password_hash) {
    throw new ToolError('CODE_INVALID', 'This code is no longer valid. Request a new code and try again.');
  }
  await consumeCode(db, row.id);
  return createVerifiedUser(db, {
    email,
    passwordHash: data.password_hash,
    name: data.name,
    profile: data.profile,
  });
}

export async function resendSignupCode(db: Db, rawEmail: string): Promise<{ expiresInSeconds: number }> {
  const email = normalizeEmail(rawEmail);
  const existing = await db.one('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) {
    // Account already exists; do not reveal or send anything extra.
    await new Promise((resolve) => setTimeout(resolve, 150));
    return { expiresInSeconds: OTP_TTL_SECONDS };
  }
  const latest = await db.one<{ data: unknown }>(
    `SELECT data FROM email_verifications
      WHERE email = $1 AND purpose = 'signup'
      ORDER BY sent_at DESC
      LIMIT 1`,
    [email],
  );
  if (!latest) {
    // No pending signup for this email. Return the same shape as a real resend.
    return { expiresInSeconds: OTP_TTL_SECONDS };
  }
  const data = parseData(latest.data);
  if (!data.password_hash) return { expiresInSeconds: OTP_TTL_SECONDS };
  return sendVerificationCode(db, {
    email,
    purpose: 'signup',
    name: data.name,
    passwordHash: data.password_hash,
    profile: data.profile,
  });
}

// ---------------------------------------------------------------------------
// Password reset (same code mechanism)
// ---------------------------------------------------------------------------

export async function startPasswordReset(db: Db, rawEmail: string): Promise<{ ok: true; message: string }> {
  const email = normalizeEmail(rawEmail);
  const generic = { ok: true as const, message: RESET_GENERIC_MESSAGE };
  const user = await db.one('SELECT id FROM users WHERE email = $1', [email]);
  if (!user) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    return generic;
  }
  try {
    await sendVerificationCode(db, { email, purpose: 'reset' });
  } catch (err) {
    // Keep one generic response for known and unknown emails, even at the send limit.
    if (err instanceof ToolError && (err.code === 'TOO_MANY_CODES' || err.code === 'EMAIL_SEND_FAILED')) {
      console.error('Password reset email was not sent:', err.message);
      return generic;
    }
    throw err;
  }
  return generic;
}

export async function resetPassword(
  db: Db,
  input: { email: string; code: string; password: string },
): Promise<{ ok: true }> {
  const email = normalizeEmail(input.email);
  const row = await checkCode(db, email, 'reset', input.code);
  const user = await db.one<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
  if (!user) {
    throw new ToolError('CODE_INVALID', 'The code is not correct. Request a new code and try again.');
  }
  const passwordHash = await hashPassword(input.password);
  await consumeCode(db, row.id);
  await db.query('DELETE FROM api_tokens WHERE user_id = $1', [user.id]);
  await db.query(
    `UPDATE users
        SET password_hash = $2,
            email_verified_at = COALESCE(email_verified_at, now()),
            session_version = session_version + 1
      WHERE id = $1`,
    [user.id, passwordHash],
  );
  return { ok: true };
}
