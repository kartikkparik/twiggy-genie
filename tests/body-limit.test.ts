import { describe, expect, it } from 'vitest';
import { getDb } from '@/db';
import { createEvalUser } from '@/core/users';
import { POST as loginPost } from '../app/api/auth/login/route';
import { POST as mcpPost } from '../app/mcp/route';
import { NextRequest } from 'next/server';

function oversizedStream(chunkSize = 65536, total = 2 * 1024 * 1024): ReadableStream<Uint8Array> {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= total) {
        controller.close();
        return;
      }
      const size = Math.min(chunkSize, total - sent);
      controller.enqueue(new Uint8Array(size));
      sent += size;
    },
  });
}

function makeReq(url: string, body: BodyInit | null, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(url, { method: 'POST', body, headers });
}

describe('body limit (N1)', () => {
  it('login: chunked oversized body -> 413', async () => {
    const req = makeReq('http://localhost/api/auth/login', oversizedStream());
    const res = await loginPost(req);
    expect(res.status).toBe(413);
  });

  it('login: false small content-length with large body -> 413', async () => {
    const req = makeReq('http://localhost/api/auth/login', oversizedStream(), { 'content-length': '10' });
    const res = await loginPost(req);
    expect(res.status).toBe(413);
  });

  it('mcp: chunked oversized body -> 413', async () => {
    const db = await getDb();
    const user = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru' });
    const req = makeReq('http://localhost/mcp', oversizedStream(), { authorization: `Bearer ${user.token}` });
    const res = await mcpPost(req);
    expect(res.status).toBe(413);
  });

  it('mcp: false small content-length with large body -> 413', async () => {
    const db = await getDb();
    const user = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru' });
    const req = makeReq('http://localhost/mcp', oversizedStream(), {
      authorization: `Bearer ${user.token}`,
      'content-length': '10',
    });
    const res = await mcpPost(req);
    expect(res.status).toBe(413);
  });
});