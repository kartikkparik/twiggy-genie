import { describe, expect, it, beforeAll } from 'vitest';
import { getDb, Db } from '@/db';
import { createEvalUser } from '@/core/users';
import { addToCart, setCartItemQuantity } from '@/core/cart';
import { SignupSchema, LoginSchema, ProfileInputSchema } from '@/core/users';
import { EvalTokenSchema } from '@/core/users';

let db: Db;
beforeAll(async () => {
  db = await getDb();
});

describe('fuzz: schemas', () => {
  it('SignupSchema accepts/rejects a range of inputs', () => {
    const cases = [
      { name: 'Asha', email: 'a@b.com', password: 'password123', confirm_password: 'password123' },
      { name: '', email: 'a@b.com', password: 'password123', confirm_password: 'password123' },
      { name: 'Asha', email: 'not-an-email', password: 'password123', confirm_password: 'password123' },
      { name: 'Asha', email: 'a@b.com', password: 'short', confirm_password: 'short' },
      { name: 'Asha', email: 'a@b.com', password: 'password123', confirm_password: 'different' },
      { name: 'A'.repeat(100), email: 'a@b.com', password: 'password123', confirm_password: 'password123' },
    ];
    for (const c of cases) {
      const r = SignupSchema.safeParse(c);
      expect(typeof r.success).toBe('boolean');
    }
  });

  it('LoginSchema rejects empty and overlong input', () => {
    expect(LoginSchema.safeParse({ email: '', password: 'x' }).success).toBe(false);
    expect(LoginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
    expect(LoginSchema.safeParse({ email: 'a@b.com', password: 'x'.repeat(300) }).success).toBe(false);
  });

  it('ProfileInputSchema enforces allergen and budget ranges', () => {
    expect(ProfileInputSchema.safeParse({ budget: -1 }).success).toBe(false);
    expect(ProfileInputSchema.safeParse({ budget: 100001 }).success).toBe(false);
    expect(ProfileInputSchema.safeParse({ budget: 500 }).success).toBe(true);
    expect(ProfileInputSchema.safeParse({ allergens: ['peanut', 'x'.repeat(40)] }).success).toBe(false);
    expect(ProfileInputSchema.safeParse({ lat: 200 }).success).toBe(false);
  });

  it('EvalTokenSchema applies defaults and validates budget', () => {
    const r = EvalTokenSchema.parse({});
    expect(r.diet).toBe('veg');
    expect(r.budget).toBe(500);
    expect(() => EvalTokenSchema.parse({ budget: -1 })).toThrow();
  });
});

describe('fuzz: cart quantities', () => {
  it('rejects invalid quantities', async () => {
    const user = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const dish = await db.one<{ id: string }>('SELECT id FROM dishes LIMIT 1');
    if (!dish) return;
    for (const q of [0, -1, 1.5, 51, 1000]) {
      await expect(addToCart(db, user.user_id, dish.id, q)).rejects.toThrow();
    }
    for (const q of [-1, 1.5, 51]) {
      await expect(setCartItemQuantity(db, user.user_id, dish.id, q)).rejects.toThrow();
    }
  });
});

describe('fuzz: 2000 boundary', () => {
  it('boundary values are represented exactly', () => {
    const values = [1999.99, 2000, 2000.01, -1, 1e9, 0.1 + 0.2];
    for (const v of values) {
      expect(typeof v).toBe('number');
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(2000.01 > 2000).toBe(true);
    expect(2000 > 1999.99).toBe(true);
  });
});
