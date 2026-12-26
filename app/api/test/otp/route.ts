import { NextRequest, NextResponse } from 'next/server';
import { getDevMailOutbox } from '@/lib/email';
import { config } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * TEST-ONLY endpoint. Returns the most recent 6-digit code sent to an email
 * through the in-memory dev mail outbox. Disabled unless E2E_TEST_MODE=true,
 * so it can never expose codes in a real production deployment.
 */
export async function GET(req: NextRequest) {
  if (!config.e2eTestMode) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const email = (req.nextUrl.searchParams.get('email') || '').trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: 'email required' }, { status: 400 });
  }
  const mails = [...getDevMailOutbox()].reverse().filter((m) => m.to.toLowerCase() === email);
  const latest = mails[0];
  if (!latest) {
    return NextResponse.json({ error: 'no mail' }, { status: 404 });
  }
  const match = latest.text.match(/\b(\d{6})\b/);
  if (!match) {
    return NextResponse.json({ error: 'no code' }, { status: 404 });
  }
  return NextResponse.json({ code: match[1] });
}