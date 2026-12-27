import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken } from '@/auth/jwt';
import { createUser } from '@/core/users';
import { callTool } from '@/core/tools';
import { getDb } from '@/db';
import { PATCH as mePatch } from '../app/api/auth/me/route';

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

async function patchMe(userId: string, body: Record<string, unknown>) {
  const session = await signSessionToken(userId, 0);
  return mePatch(
    new NextRequest('http://localhost/api/auth/me', {
      method: 'PATCH',
      headers: { cookie: `twiggy_session=${session}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

describe('PATCH /api/auth/me city change', () => {
  it('clears a cart whose restaurant is in another city when the city changes', async () => {
    const db = await getDb();
    const user = await createUser(db, {
      name: 'Asha',
      email: uniqueEmail('city-change'),
      password: 'password123',
      profile: { city: 'Pune', diet: 'veg' },
    });
    const dish = await db.one<{ id: string }>(
      "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE lower(r.city) = 'pune' AND d.veg_type = 'veg' LIMIT 1",
    );
    expect(dish).not.toBeNull();
    await callTool({ db, userId: user.id }, 'add_to_cart', { dish_id: dish!.id, quantity: 1 });
    const before = await callTool({ db, userId: user.id }, 'view_cart', {});
    expect(before.empty).toBe(false);

    const res = await patchMe(user.id, { city: 'Delhi' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.profile.city).toBe('Delhi');

    const after = await callTool({ db, userId: user.id }, 'view_cart', {});
    expect(after.empty).toBe(true);
  });

  it('keeps the cart when the city stays the same', async () => {
    const db = await getDb();
    const user = await createUser(db, {
      name: 'Asha',
      email: uniqueEmail('city-same'),
      password: 'password123',
      profile: { city: 'Pune', diet: 'veg' },
    });
    const dish = await db.one<{ id: string }>(
      "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE lower(r.city) = 'pune' AND d.veg_type = 'veg' LIMIT 1",
    );
    await callTool({ db, userId: user.id }, 'add_to_cart', { dish_id: dish!.id, quantity: 1 });

    const res = await patchMe(user.id, { budget: 650, address: 'Koregaon Park' });
    expect(res.status).toBe(200);

    const after = await callTool({ db, userId: user.id }, 'view_cart', {});
    expect(after.empty).toBe(false);
  });
});
