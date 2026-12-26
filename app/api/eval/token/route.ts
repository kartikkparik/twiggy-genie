import { NextRequest, NextResponse } from 'next/server';
import { createEvalUser, EvalTokenSchema } from '@/core/users';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/eval/token
 * Body: {"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}
 * Creates a fresh user with that profile and returns {"token": "..."}.
 * The token works as the MCP bearer token for /mcp.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`eval-token:${ip}`, 120, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const body = await readJson(req);
    const input = EvalTokenSchema.parse(body ?? {});
    const db = await getDb();
    const result = await createEvalUser(db, input);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
