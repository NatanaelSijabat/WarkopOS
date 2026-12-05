import { Hono, type Context } from 'hono';
import { ROLES, parseSettings } from '../config';
import { audit } from '../audit';
import { db } from '../db';
import { hashPassword, randomToken, sha256 } from '../lib/crypto';
import { badRequest, conflict, notFound } from '../lib/errors';
import { businessDate, validateTimezone } from '../lib/time';
import { jsonBody, query, requireRole, type AppEnv } from '../http';
import {
  auditQuerySchema,
  categorySchema,
  memberSchema,
  memberUpdateSchema,
  menuItemSchema,
  menuItemUpdateSchema,
  reportQuerySchema,
  settingsSchema,
  tableSchema,
  tableUpdateSchema,
} from '../schemas';
import { menuPerformanceReport, reconciliationReport, salesReport } from '../services/reports';
import { listShifts } from '../services/shifts';

export const ownerRoutes = new Hono<AppEnv>();

function tenant(c: Context<AppEnv>): string {
  return c.get('tenantId');
}

ownerRoutes.get('/overview', async (c) => {
  const tenantId = tenant(c);
  const record = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!record) throw notFound('Tenant not found');
  const today = businessDate(new Date(), record.timezone, record.businessDayCutoffHour);
  const [sales, tableCount, openSessions, activeOrders, members, categories, items, openShift] =
    await Promise.all([
      salesReport(tenantId, { from: today, to: today }),
      db.diningTable.count({ where: { tenantId } }),
      db.tableSession.count({ where: { tenantId, status: 'OPEN' } }),
      db.order.count({
        where: { tenantId, status: { in: ['SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY'] } },
      }),
      db.tenantMembership.count({ where: { tenantId, status: 'ACTIVE' } }),
      db.menuCategory.count({ where: { tenantId } }),
      db.menuItem.count({ where: { tenantId, archivedAt: null } }),
      db.shift.findFirst({ where: { tenantId, status: 'OPEN' } }),
    ]);
  return c.json({
    today,
    sales,
    counts: { tables: tableCount, openSessions, activeOrders, members, categories, items },
    openShift: openShift && { id: openShift.id, openedAt: openShift.openedAt.toISOString() },
  });
});

// ---- Tables ----
ownerRoutes.get('/tables', async (c) => {
  return c.json({
    tables: await db.diningTable.findMany({
      where: { tenantId: tenant(c) },
      orderBy: { tableNumber: 'asc' },
      select: {
        id: true,
        tableNumber: true,
        displayName: true,
        status: true,
        tokenActive: true,
        createdAt: true,
      },
    }),
  });
});

ownerRoutes.post('/tables', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, tableSchema);
  const token = randomToken(32);
  const created = await db.$transaction(async (tx) => {
    const row = await tx.diningTable.create({
      data: {
        tenantId: tenant(c),
        tableNumber: body.tableNumber,
        displayName: body.displayName,
        publicTokenHash: sha256(token),
      },
    });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'TABLE_CREATED',
      entityType: 'DINING_TABLE',
      entityId: row.id,
      after: { tableNumber: row.tableNumber, displayName: row.displayName },
      requestId: c.get('requestId'),
    });
    return row;
  });
  return c.json({ table: { ...created, publicToken: token } }, 201);
});

ownerRoutes.patch('/tables/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, tableUpdateSchema);
  const current = await db.diningTable.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Table not found');
  const updated = await db.diningTable.update({ where: { id: current.id }, data: body });
  return c.json({ table: updated });
});

ownerRoutes.post('/tables/:id/rotate-token', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const current = await db.diningTable.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Table not found');
  const token = randomToken(32);
  await db.$transaction(async (tx) => {
    await tx.diningTable.update({
      where: { id: current.id },
      data: { publicTokenHash: sha256(token), tokenActive: true },
    });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'TABLE_TOKEN_ROTATED',
      entityType: 'DINING_TABLE',
      entityId: current.id,
      requestId: c.get('requestId'),
    });
  });
  return c.json({ publicToken: token });
});

ownerRoutes.post('/tables/:id/revoke-token', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const current = await db.diningTable.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Table not found');
  await db.$transaction(async (tx) => {
    await tx.diningTable.update({ where: { id: current.id }, data: { tokenActive: false } });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'TABLE_TOKEN_REVOKED',
      entityType: 'DINING_TABLE',
      entityId: current.id,
      requestId: c.get('requestId'),
    });
  });
  return c.json({ ok: true });
});

// ---- Menu categories ----
ownerRoutes.get('/categories', async (c) => {
  return c.json({
    categories: await db.menuCategory.findMany({
      where: { tenantId: tenant(c) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { items: { where: { archivedAt: null }, orderBy: { name: 'asc' } } },
    }),
  });
});

ownerRoutes.post('/categories', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, categorySchema);
  const created = await db.menuCategory.create({
    data: {
      tenantId: tenant(c),
      name: body.name,
      sortOrder: body.sortOrder ?? 0,
      isActive: body.isActive ?? true,
    },
  });
  return c.json({ category: created }, 201);
});

ownerRoutes.patch('/categories/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, categorySchema.partial());
  const current = await db.menuCategory.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Category not found');
  return c.json({ category: await db.menuCategory.update({ where: { id: current.id }, data: body }) });
});

// ---- Menu items ----
ownerRoutes.post('/menu-items', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, menuItemSchema);
  const category = await db.menuCategory.findFirst({ where: { id: body.categoryId, tenantId: tenant(c) } });
  if (!category) throw badRequest('Category not found in this tenant');
  const created = await db.menuItem.create({
    data: {
      tenantId: tenant(c),
      categoryId: category.id,
      name: body.name,
      description: body.description ?? null,
      price: body.price,
      isAvailable: body.isAvailable ?? true,
      station: body.station ?? 'DEFAULT',
      imageUrl: body.imageUrl ?? null,
    },
  });
  return c.json({ item: created }, 201);
});

ownerRoutes.patch('/menu-items/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, menuItemUpdateSchema);
  const current = await db.menuItem.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Menu item not found');
  if (body.categoryId) {
    const category = await db.menuCategory.findFirst({ where: { id: body.categoryId, tenantId: tenant(c) } });
    if (!category) throw badRequest('Category not found in this tenant');
  }
  const updated = await db.menuItem.update({ where: { id: current.id }, data: body });
  await audit(db, {
    tenantId: tenant(c),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    action: 'MENU_ITEM_UPDATED',
    entityType: 'MENU_ITEM',
    entityId: current.id,
    before: { price: current.price, isAvailable: current.isAvailable, name: current.name },
    after: { price: updated.price, isAvailable: updated.isAvailable, name: updated.name },
    requestId: c.get('requestId'),
  });
  return c.json({ item: updated });
});

ownerRoutes.post('/menu-items/:id/archive', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const current = await db.menuItem.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Menu item not found');
  await db.$transaction(async (tx) => {
    await tx.menuItem.update({ where: { id: current.id }, data: { archivedAt: new Date(), isAvailable: false } });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'MENU_ITEM_ARCHIVED',
      entityType: 'MENU_ITEM',
      entityId: current.id,
      requestId: c.get('requestId'),
    });
  });
  return c.json({ ok: true });
});

// ---- Members ----
ownerRoutes.get('/members', async (c) => {
  const members = await db.tenantMembership.findMany({
    where: { tenantId: tenant(c) },
    include: { user: { select: { id: true, name: true, email: true, status: true } } },
    orderBy: { createdAt: 'asc' },
  });
  return c.json({
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      status: m.status,
    })),
  });
});

ownerRoutes.post('/members', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, memberSchema);
  const result = await db.$transaction(async (tx) => {
    let user = await tx.user.findUnique({ where: { email: body.email } });
    if (!user) {
      if (!body.password) throw badRequest('Password is required for a new user');
      user = await tx.user.create({
        data: { name: body.name, email: body.email, passwordHash: await hashPassword(body.password) },
      });
    }
    const existing = await tx.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenant(c), userId: user.id } },
    });
    if (existing) throw conflict('User is already a member');
    const membership = await tx.tenantMembership.create({
      data: { tenantId: tenant(c), userId: user.id, role: body.role },
    });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'MEMBER_ADDED',
      entityType: 'TENANT_MEMBERSHIP',
      entityId: membership.id,
      after: { email: body.email, role: body.role },
      requestId: c.get('requestId'),
    });
    return membership;
  });
  return c.json({ member: result }, 201);
});

ownerRoutes.patch('/members/:id', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, memberUpdateSchema);
  const current = await db.tenantMembership.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
  if (!current) throw notFound('Member not found');
  const updated = await db.tenantMembership.update({ where: { id: current.id }, data: body });
  await audit(db, {
    tenantId: tenant(c),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    action: 'MEMBER_UPDATED',
    entityType: 'TENANT_MEMBERSHIP',
    entityId: current.id,
    before: { role: current.role, status: current.status },
    after: { role: updated.role, status: updated.status },
    requestId: c.get('requestId'),
  });
  return c.json({ member: updated });
});

// ---- Settings ----
ownerRoutes.get('/settings', async (c) => {
  const record = await db.tenant.findUnique({ where: { id: tenant(c) } });
  if (!record) throw notFound('Tenant not found');
  return c.json({
    name: record.name,
    timezone: record.timezone,
    businessDayCutoffHour: record.businessDayCutoffHour,
    ...parseSettings(record.settings),
  });
});

ownerRoutes.patch('/settings', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, settingsSchema);
  const record = await db.tenant.findUnique({ where: { id: tenant(c) } });
  if (!record) throw notFound('Tenant not found');
  if (body.timezone && !validateTimezone(body.timezone)) throw badRequest('Unknown timezone');
  const existing = parseSettings(record.settings);
  const merged: Record<string, unknown> = { ...existing };
  for (const [key, value] of Object.entries(body)) {
    if (value !== undefined && key in merged) merged[key] = value;
  }
  const updated = await db.tenant.update({
    where: { id: record.id },
    data: {
      settings: JSON.stringify(merged),
      ...(body.timezone ? { timezone: body.timezone } : {}),
      ...(body.businessDayCutoffHour !== undefined
        ? { businessDayCutoffHour: body.businessDayCutoffHour }
        : {}),
    },
  });
  await audit(db, {
    tenantId: tenant(c),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    action: 'SETTINGS_UPDATED',
    entityType: 'TENANT',
    entityId: record.id,
    before: { settings: record.settings, timezone: record.timezone },
    after: { settings: updated.settings, timezone: updated.timezone },
    requestId: c.get('requestId'),
  });
  return c.json({
    name: updated.name,
    timezone: updated.timezone,
    businessDayCutoffHour: updated.businessDayCutoffHour,
    ...parseSettings(updated.settings),
  });
});

// ---- Reports and audit ----
ownerRoutes.get('/reports/sales', async (c) => {
  const range = query(c, reportQuerySchema);
  return c.json(await salesReport(tenant(c), range));
});
ownerRoutes.get('/reports/menu-performance', async (c) => {
  const range = query(c, reportQuerySchema);
  return c.json(await menuPerformanceReport(tenant(c), range));
});
ownerRoutes.get('/reports/reconciliation', async (c) => {
  return c.json(await reconciliationReport(tenant(c)));
});
ownerRoutes.get('/reports/shifts', async (c) => {
  return c.json({ shifts: await listShifts(tenant(c)) });
});

ownerRoutes.get('/audit', async (c) => {
  const { limit, action } = query(c, auditQuerySchema);
  const logs = await db.auditLog.findMany({
    where: { tenantId: tenant(c), ...(action ? { action } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit ?? 100,
  });
  return c.json({ logs });
});

ownerRoutes.get('/roles', (c) => c.json({ roles: ROLES }));
