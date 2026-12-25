import { SignJWT, jwtVerify } from 'jose';
import { config } from '@/lib/config';

const secretKey = () => new TextEncoder().encode(config.sessionSecret);

export async function signSessionToken(userId: string, sessionVersion = 0): Promise<string> {
  return new SignJWT({ sub: userId, ver: sessionVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + config.sessionTtlSeconds)
    .sign(secretKey());
}

interface SessionPayload {
  sub: string;
  ver: number;
}

async function readPayload(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string') return null;
    const ver = typeof payload.ver === 'number' ? payload.ver : 0;
    return { sub: payload.sub, ver };
  } catch {
    return null;
  }
}

/** Returns the user id for a valid, unexpired token, or null. */
export async function verifySessionToken(token: string): Promise<string | null> {
  const p = await readPayload(token);
  return p ? p.sub : null;
}

/** Returns the session version embedded in a valid token, or null if invalid. */
export async function sessionTokenVersion(token: string): Promise<number | null> {
  const p = await readPayload(token);
  return p ? p.ver : null;
}

export const SESSION_COOKIE = 'twiggy_session';
