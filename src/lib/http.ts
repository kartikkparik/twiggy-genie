import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ToolError } from './errors';

export async function readJson(req: Request): Promise<unknown> {
  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 1_048_576) {
    throw new ToolError('INVALID_INPUT', 'Request body is too large.');
  }
  try {
    return await req.json();
  } catch {
    throw new ToolError('INVALID_INPUT', 'Request body must be valid JSON.');
  }
}

const STATUS_BY_CODE: Record<string, number> = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  ALLERGEN_BLOCKED: 422,
  DIET_BLOCKED: 422,
  RESTAURANT_CLOSED: 409,
  CART_EMPTY: 409,
  CART_CONFLICT: 409,
  CONFIRMATION_REQUIRED: 400,
  CONFIRMATION_INVALID: 400,
  CONFIRMATION_EXPIRED: 410,
  CONFIRMATION_USED: 409,
  CONFIRMATION_MISMATCH: 409,
  OVER_LIMIT_CONFIRMATION_REQUIRED: 409,
  CANNOT_CANCEL: 409,
  CODE_INVALID: 400,
  CODE_EXPIRED: 410,
  CODE_USED: 409,
  TOO_MANY_ATTEMPTS: 429,
  TOO_MANY_CODES: 429,
  EMAIL_NOT_VERIFIED: 403,
  EMAIL_SEND_FAILED: 502,
};

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ToolError) {
    return NextResponse.json(
      { error: err.toJSON() },
      { status: STATUS_BY_CODE[err.code] ?? 400 },
    );
  }
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    return NextResponse.json(
      { error: { code: 'INVALID_INPUT', message: issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid input' } },
      { status: 400 },
    );
  }
  console.error('Unhandled API error:', err);
  return NextResponse.json(
    { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } },
    { status: 500 },
  );
}

export function unauthorized(message = 'Please log in to continue.'): NextResponse {
  return NextResponse.json({ error: { code: 'UNAUTHORIZED', message } }, { status: 401 });
}

export function tooManyRequests(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: { code: 'RATE_LIMITED', message: `Too many requests. Retry in ${retryAfterSeconds} seconds.` } },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
  );
}
