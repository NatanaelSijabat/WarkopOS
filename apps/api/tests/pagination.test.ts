import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authHeaders, db, json, login, reset, seed, type SeedResult } from './helpers';

let s: SeedResult;

beforeEach(async () => {
  await reset();
  s = await seed();
});

describe('Cursor pagination', () => {
  it('walks audit logs page by page without overlap and ends cleanly', async () => {
    const owner = await login('a-owner@test.local');
    const records = Array.from({ length: 5 }, (_, index) => ({
      tenantId: s.tenantA,
      actorLabel: `Actor ${index}`,
      action: 'PAGINATION_TEST',
      entityType: 'TEST',
      requestId: `pagination-${index}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
    }));
    await db.auditLog.createMany({ data: records });

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 3; page += 1) {
      const url = `/api/owner/audit?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const response = await app.request(url, { headers: authHeaders(owner) });
      expect(response.status).toBe(200);
      const body = await json<{ logs: Array<{ id: string }>; nextCursor: string | null }>(response);
      expect(body.logs.length).toBe(page === 2 ? 1 : 2);
      for (const log of body.logs) {
        expect(seen).not.toContain(log.id);
        seen.push(log.id);
      }
      cursor = body.nextCursor;
    }
    expect(seen).toHaveLength(5);
    expect(cursor).toBeNull();
  });

  it('rejects an invalid cursor', async () => {
    const owner = await login('a-owner@test.local');
    const response = await app.request('/api/owner/audit?cursor=not-a-cursor', {
      headers: authHeaders(owner),
    });
    expect(response.status).toBe(400);
  });
});
