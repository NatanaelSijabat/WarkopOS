import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authHeaders, db, json, login, reset, seed, type SeedResult } from './helpers';
import { hashPassword } from '../src/lib/crypto';

let s: SeedResult;

async function expectRejects(operation: () => Promise<unknown>): Promise<void> {
  let threw = false;
  try {
    await operation();
  } catch {
    threw = true;
  }
  expect(threw).toBe(true);
}

beforeEach(async () => {
  await reset();
  s = await seed();
});

describe('Composite FK tenant consistency', () => {
  it('rejects cross-tenant parent references at the database level', async () => {
    const categoryB = await db.menuCategory.findFirst({ where: { tenantId: s.tenantB } });
    if (!categoryB) throw new Error('Tenant B category not found');

    await expectRejects(() =>
      db.menuItem.create({
        data: { tenantId: s.tenantA, categoryId: categoryB.id, name: 'Cross Tenant Item', price: 1000 },
      }),
    );

    await expectRejects(() => db.tableSession.create({ data: { tenantId: s.tenantA, tableId: s.tableB } }));

    const valid = await db.tableSession.create({ data: { tenantId: s.tenantA, tableId: s.tableA } });
    expect(valid.id).toBeTruthy();
    expect(valid.tenantId).toBe(s.tenantA);
  });
});

describe('Explicit tenant selection via ?tenant=', () => {
  it('resolves the requested membership and denies non-members', async () => {
    const passwordHash = await hashPassword('password123');
    const user = await db.user.create({
      data: { email: 'switch@test.local', name: 'Switch User', passwordHash },
    });
    await db.tenantMembership.createMany({
      data: [
        {
          tenantId: s.tenantA,
          userId: user.id,
          displayName: 'Switch User A',
          role: 'OWNER',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        },
        {
          tenantId: s.tenantB,
          userId: user.id,
          displayName: 'Switch User B',
          role: 'WAITER',
          createdAt: new Date('2026-01-02T00:00:00.000Z'),
        },
      ],
    });

    const session = await login('switch@test.local');

    const primary = await app.request('/api/auth/me', { headers: authHeaders(session) });
    expect(primary.status).toBe(200);
    const primaryBody = await json<{ tenantId: string; role: string }>(primary);
    expect(primaryBody.tenantId).toBe(s.tenantA);
    expect(primaryBody.role).toBe('OWNER');

    const switched = await app.request(`/api/auth/me?tenant=${s.tenantB}`, {
      headers: authHeaders(session),
    });
    expect(switched.status).toBe(200);
    const switchedBody = await json<{ tenantId: string; role: string }>(switched);
    expect(switchedBody.tenantId).toBe(s.tenantB);
    expect(switchedBody.role).toBe('WAITER');

    const denied = await app.request('/api/auth/me?tenant=not-a-member-tenant', {
      headers: authHeaders(session),
    });
    expect(denied.status).toBe(403);
  });
});

describe('Database CHECK-equivalent constraints', () => {
  it('rejects negative money and invalid status values at the database level', async () => {
    const categoryA = await db.menuCategory.findFirst({ where: { tenantId: s.tenantA } });
    if (!categoryA) throw new Error('Tenant A category not found');

    await expectRejects(() =>
      db.menuItem.create({
        data: { tenantId: s.tenantA, categoryId: categoryA.id, name: 'Negative Price', price: -1000 },
      }),
    );

    const session = await db.tableSession.create({ data: { tenantId: s.tenantA, tableId: s.tableA } });
    await expectRejects(() =>
      db.payment.create({
        data: {
          tenantId: s.tenantA,
          tableSessionId: session.id,
          method: 'CASH',
          status: 'BOGUS',
          amount: 1000,
          idempotencyKey: 'check-bogus-status',
        },
      }),
    );

    await expectRejects(() =>
      db.payment.create({
        data: {
          tenantId: s.tenantA,
          tableSessionId: session.id,
          method: 'CASH',
          status: 'PAID',
          amount: -1000,
          idempotencyKey: 'check-negative-amount',
        },
      }),
    );
  });
});
