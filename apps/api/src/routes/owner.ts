import { Hono, type Context } from 'hono';
import { ROLES, parseSettings } from '../config';
import { audit } from '../audit';
import { db } from '../db';
import { hashPassword, randomToken, sha256 } from '../lib/crypto';
import { beforeCursor, decodeCursor, paginate } from '../lib/pagination';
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
  paginationSchema,
  reportQuerySchema,
  settingsSchema,
  shiftTemplateSchema,
  shiftTemplateUpdateSchema,
  tableSchema,
  tableUpdateSchema,
} from '../schemas';
import { menuPerformanceReport, reconciliationReport, salesReport } from '../services/reports';
import { listShiftTemplates, listShifts, upsertShiftTemplate } from '../services/shifts';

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
  return c.json(
    {
      table: {
        id: created.id,
        tableNumber: created.tableNumber,
        displayName: created.displayName,
        status: created.status,
        tokenActive: created.tokenActive,
        createdAt: created.createdAt.toISOString(),
      },
      publicToken: token,
    },
    201,
  );
});

ownerRoutes.patch('/tables/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, tableUpdateSchema);
  const updated = await db.$transaction(async (tx) => {
    const current = await tx.diningTable.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
    if (!current) throw notFound('Table not found');
    const row = await tx.diningTable.update({ where: { id: current.id }, data: body });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'TABLE_UPDATED',
      entityType: 'DINING_TABLE',
      entityId: row.id,
      before: { tableNumber: current.tableNumber, displayName: current.displayName },
      after: { tableNumber: row.tableNumber, displayName: row.displayName },
      requestId: c.get('requestId'),
    });
    return row;
  });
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
  const created = await db.$transaction(async (tx) => {
    const row = await tx.menuCategory.create({
      data: {
        tenantId: tenant(c),
        name: body.name,
        sortOrder: body.sortOrder ?? 0,
        isActive: body.isActive ?? true,
      },
    });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'CATEGORY_CREATED',
      entityType: 'MENU_CATEGORY',
      entityId: row.id,
      after: { name: row.name, sortOrder: row.sortOrder },
      requestId: c.get('requestId'),
    });
    return row;
  });
  return c.json({ category: created }, 201);
});

ownerRoutes.patch('/categories/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, categorySchema.partial());
  const updated = await db.$transaction(async (tx) => {
    const current = await tx.menuCategory.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
    if (!current) throw notFound('Category not found');
    const row = await tx.menuCategory.update({ where: { id: current.id }, data: body });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'CATEGORY_UPDATED',
      entityType: 'MENU_CATEGORY',
      entityId: row.id,
      before: { name: current.name, isActive: current.isActive, sortOrder: current.sortOrder },
      after: { name: row.name, isActive: row.isActive, sortOrder: row.sortOrder },
      requestId: c.get('requestId'),
    });
    return row;
  });
  return c.json({ category: updated });
});

// ---- Menu items ----
ownerRoutes.post('/menu-items', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, menuItemSchema);
  const category = await db.menuCategory.findFirst({ where: { id: body.categoryId, tenantId: tenant(c) } });
  if (!category) throw badRequest('Category not found in this tenant');
  const created = await db.$transaction(async (tx) => {
    const row = await tx.menuItem.create({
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
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'MENU_ITEM_CREATED',
      entityType: 'MENU_ITEM',
      entityId: row.id,
      after: { name: row.name, price: row.price, categoryId: row.categoryId },
      requestId: c.get('requestId'),
    });
    return row;
  });
  return c.json({ item: created }, 201);
});

ownerRoutes.patch('/menu-items/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER']);
  const body = await jsonBody(c, menuItemUpdateSchema);
  const updated = await db.$transaction(async (tx) => {
    const current = await tx.menuItem.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
    if (!current) throw notFound('Menu item not found');
    if (body.categoryId) {
      const category = await tx.menuCategory.findFirst({ where: { id: body.categoryId, tenantId: tenant(c) } });
      if (!category) throw badRequest('Category not found in this tenant');
    }
    const row = await tx.menuItem.update({ where: { id: current.id }, data: body });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'MENU_ITEM_UPDATED',
      entityType: 'MENU_ITEM',
      entityId: current.id,
      before: { price: current.price, isAvailable: current.isAvailable, name: current.name },
      after: { price: row.price, isAvailable: row.isAvailable, name: row.name },
      requestId: c.get('requestId'),
    });
    return row;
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
      name: m.displayName,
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
    const duplicateName = await tx.tenantMembership.findFirst({
      where: { tenantId: tenant(c), displayName: body.displayName },
    });
    if (duplicateName) throw conflict('Nama staf sudah digunakan di tenant ini');
    let user = await tx.user.findUnique({ where: { email: body.email } });
    if (!user) {
      if (!body.password) throw badRequest('Password is required for a new user');
      user = await tx.user.create({
        data: {
          name: body.name ?? body.displayName,
          email: body.email,
          passwordHash: await hashPassword(body.password),
        },
      });
    }
    const existing = await tx.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenant(c), userId: user.id } },
    });
    if (existing) throw conflict('User is already a member');
    const membership = await tx.tenantMembership.create({
      data: { tenantId: tenant(c), userId: user.id, displayName: body.displayName, role: body.role },
    });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'MEMBER_ADDED',
      entityType: 'TENANT_MEMBERSHIP',
      entityId: membership.id,
      after: { email: body.email, displayName: body.displayName, role: body.role },
      requestId: c.get('requestId'),
    });
    return membership;
  });
  return c.json({ member: result }, 201);
});

ownerRoutes.patch('/members/:id', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, memberUpdateSchema);
  const updated = await db.$transaction(async (tx) => {
    const current = await tx.tenantMembership.findFirst({ where: { id: c.req.param('id'), tenantId: tenant(c) } });
    if (!current) throw notFound('Member not found');
    if (body.displayName && body.displayName !== current.displayName) {
      const duplicateName = await tx.tenantMembership.findFirst({
        where: { tenantId: tenant(c), displayName: body.displayName },
      });
      if (duplicateName) throw conflict('Nama staf sudah digunakan di tenant ini');
    }
    const row = await tx.tenantMembership.update({ where: { id: current.id }, data: body });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'MEMBER_UPDATED',
      entityType: 'TENANT_MEMBERSHIP',
      entityId: current.id,
      before: { displayName: current.displayName, role: current.role, status: current.status },
      after: { displayName: row.displayName, role: row.role, status: row.status },
      requestId: c.get('requestId'),
    });
    return row;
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
  if (body.timezone && !validateTimezone(body.timezone)) throw badRequest('Unknown timezone');
  const updated = await db.$transaction(async (tx) => {
    const record = await tx.tenant.findUnique({ where: { id: tenant(c) } });
    if (!record) throw notFound('Tenant not found');
    const existing = parseSettings(record.settings);
    const merged: Record<string, unknown> = { ...existing };
    for (const [key, value] of Object.entries(body)) {
      if (value !== undefined && key in merged) merged[key] = value;
    }
    const row = await tx.tenant.update({
      where: { id: record.id },
      data: {
        settings: JSON.stringify(merged),
        ...(body.timezone ? { timezone: body.timezone } : {}),
        ...(body.businessDayCutoffHour !== undefined
          ? { businessDayCutoffHour: body.businessDayCutoffHour }
          : {}),
      },
    });
    await audit(tx, {
      tenantId: tenant(c),
      actorUserId: c.get('userId'),
      actorLabel: c.get('actorLabel'),
      action: 'SETTINGS_UPDATED',
      entityType: 'TENANT',
      entityId: record.id,
      before: { settings: record.settings, timezone: record.timezone },
      after: { settings: row.settings, timezone: row.timezone },
      requestId: c.get('requestId'),
    });
    return row;
  });
  return c.json({
    name: updated.name,
    timezone: updated.timezone,
    businessDayCutoffHour: updated.businessDayCutoffHour,
    ...parseSettings(updated.settings),
  });
});

// ---- Shift templates ----
ownerRoutes.get('/shift-templates', async (c) => {
  requireRole(c, ['OWNER']);
  return c.json({ templates: await listShiftTemplates(tenant(c)) });
});

ownerRoutes.post('/shift-templates', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, shiftTemplateSchema);
  const template = await upsertShiftTemplate({
    tenantId: tenant(c),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    role: c.get('role'),
    requestId: c.get('requestId'),
    ...body,
  });
  return c.json({ template }, 201);
});

ownerRoutes.patch('/shift-templates/:id', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, shiftTemplateUpdateSchema);
  const current = await db.shiftTemplate.findFirst({
    where: { id: c.req.param('id'), tenantId: tenant(c) },
    include: { assignments: true },
  });
  if (!current) throw notFound('Shift template not found');
  const template = await upsertShiftTemplate({
    tenantId: tenant(c),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    role: c.get('role'),
    requestId: c.get('requestId'),
    templateId: current.id,
    name: body.name ?? current.name,
    startMinute: body.startMinute ?? current.startMinute,
    endMinute: body.endMinute ?? current.endMinute,
    daysMask: body.daysMask ?? current.daysMask,
    isActive: body.isActive ?? current.isActive,
    assignments: body.assignments ?? current.assignments.map((item) => ({
      userId: item.userId,
      roleSnapshot: item.roleSnapshot as (typeof ROLES)[number],
    })),
  });
  return c.json({ template });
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
  const { limit, cursor } = query(c, paginationSchema);
  return c.json(await listShifts(tenant(c), { limit, cursor }));
});

ownerRoutes.get('/audit', async (c) => {
  const { limit, cursor, action } = query(c, auditQuerySchema);
  const pageSize = limit ?? 100;
  const pageCursor = decodeCursor(cursor);
  const logs = await db.auditLog.findMany({
    where: {
      tenantId: tenant(c),
      ...(action ? { action } : {}),
      ...beforeCursor(pageCursor, 'createdAt'),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: pageSize + 1,
  });
  const paged = paginate(logs, pageSize, (log) => log.createdAt, (log) => log.id);
  return c.json({ logs: paged.items, nextCursor: paged.nextCursor });
});

ownerRoutes.get('/roles', (c) => c.json({ roles: ROLES }));
