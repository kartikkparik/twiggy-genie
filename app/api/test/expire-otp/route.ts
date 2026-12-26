import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { config } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!config.e2eTestMode) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const email = (req.nextUrl.searchParams.get('email') || '').trim().toLowerCase();
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 });
  const db = await getDb();
  await db.query(`UPDATE email_verifications SET expires_at = now() - interval '1 minute' WHERE email = $1`, [email]);
  return NextResponse.json({ ok: true });
}