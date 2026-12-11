import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authHeaders, db, json, login, reset, seed, type AuthSession, type SeedResult } from './helpers';

let s: SeedResult;

beforeEach(async () => {
  await reset();
  s = await seed();
});

function postJson(path: string, body: unknown, session?: AuthSession) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(session ? authHeaders(session) : {}) },
    body: JSON.stringify(body),
  });
}

function patchJson(path: string, body: unknown, session: AuthSession) {
  return app.request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...authHeaders(session) },
    body: JSON.stringify(body),
  });
}

async function members(session: AuthSession) {
  const response = await app.request('/api/owner/members', { headers: authHeaders(session) });
  expect(response.status).toBe(200);
  return json<{ members: Array<{ id: string; name: string; email: string; role: string }> }>(response);
}

describe('Staff display name uniqueness per tenant', () => {
  it('rejects duplicate names inside one tenant but allows the same name in another', async () => {
    const ownerA = await login('a-owner@test.local');
    const ownerB = await login('b-owner@test.local');

    const duplicate = await postJson('/api/owner/members', {
      email: 'new-cashier@test.local',
      displayName: 'Cashier A',
      password: 'password123',
      role: 'CASHIER',
    }, ownerA);
    expect(duplicate.status).toBe(409);

    const created = await postJson('/api/owner/members', {
      email: 'new-cashier@test.local',
      displayName: 'Kasir Baru',
      password: 'password123',
      role: 'CASHIER',
    }, ownerA);
    expect(created.status).toBe(201);
    const added = (await members(ownerA)).members.find((member) => member.email === 'new-cashier@test.local');
    expect(added?.name).toBe('Kasir Baru');

    const sameNameOtherTenant = await postJson('/api/owner/members', {
      email: 'tenant-b-cashier@test.local',
      displayName: 'Cashier A',
      password: 'password123',
      role: 'CASHIER',
    }, ownerB);
    expect(sameNameOtherTenant.status).toBe(201);
    expect((await members(ownerB)).members.some((member) => member.name === 'Cashier A')).toBe(true);
  });

  it('rejects renaming a member to a name already used in the tenant', async () => {
    const owner = await login('a-owner@test.local');
    const list = await members(owner);
    const target = list.members.find((member) => member.name === 'Waiter A');
    if (!target) throw new Error('Waiter A not found');

    const response = await patchJson(`/api/owner/members/${target.id}`, { displayName: 'Owner A' }, owner);
    expect(response.status).toBe(409);
    expect((await members(owner)).members.some((member) => member.name === 'Waiter A')).toBe(true);
  });
});
