import { SignJWT, jwtVerify } from 'jose';
import { config } from '@/lib/config';

const secretKey = () => new TextEncoder().encode(config.sessionSecret);

export async function signSessionToken(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + config.sessionTtlSeconds)
    .sign(secretKey());
}

/** Returns the user id for a valid, unexpired token, or null. */
export async function verifySessionToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE = 'twiggy_session';
