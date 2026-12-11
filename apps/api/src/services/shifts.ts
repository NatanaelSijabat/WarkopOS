import { isPrismaCode } from '../lib/prisma-errors';
import { audit } from '../audit';
import { ROLES, type Role } from '../config';
import { db, type Tx } from '../db';
import { computeBillTotals } from '../lib/billing-core';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { beforeCursor, decodeCursor, paginate, type PageCursor } from '../lib/pagination';
import { businessDate } from '../lib/time';
import type { ActorContext } from './orders';

async function unsettledSessions(tx: Tx, tenantId: string) {
  const sessions = await tx.tableSession.findMany({
    where: { tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
      table: { select: { displayName: true, tableNumber: true } },
    },
  });
  return sessions
    .map((session) => {
      const { balance } = computeBillTotals(
        session.orders,
        session.payments.map((payment) => ({ status: 'PAID', amount: payment.amount })),
      );
      return {
        sessionId: session.id,
        table: session.table.displayName || session.table.tableNumber,
        balance,
      };
    })
    .filter((session) => session.balance > 0);
}

function requireOwner(role: Role | undefined): void {
  if (role !== 'OWNER') throw forbidden('Only the owner can manage shifts');
}

function templateWarning(template: {
  startMinute: number;
  endMinute: number;
  daysMask: number;
}, timezone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dayIndex = Math.max(0, weekdays.indexOf(get('weekday')));
    const minute = Number(get('hour')) * 60 + Number(get('minute'));
    const overnight = template.endMinute < template.startMinute;
    const inWindow = overnight
      ? minute >= template.startMinute || minute < template.endMinute
      : minute >= template.startMinute && minute < template.endMinute;
    const inDay = (template.daysMask & (1 << dayIndex)) !== 0;
    if (inWindow && inDay) return null;
    return 'Dibuka di luar jadwal template shift; owner tetap dapat melanjutkan.';
  } catch {
    return null;
  }
}

export async function listShiftTemplates(tenantId: string) {
  return db.shiftTemplate.findMany({
    where: { tenantId },
    include: { assignments: true },
    orderBy: [{ startMinute: 'asc' }, { name: 'asc' }],
  });
}

export interface UpsertShiftTemplateInput extends ActorContext {
  templateId?: string;
  name: string;
  startMinute: number;
  endMinute: number;
  daysMask?: number;
  isActive?: boolean;
  assignments?: Array<{ userId: string; roleSnapshot: Role }>;
}

export async function upsertShiftTemplate(input: UpsertShiftTemplateInput) {
  requireOwner(input.role);
  if (!Number.isInteger(input.startMinute) || !Number.isInteger(input.endMinute)) {
    throw badRequest('Start and end minutes must be integers');
  }
  const assignments = input.assignments ?? [];
  return db.$transaction(async (tx) => {
    let beforeName: string | undefined;
    if (input.templateId) {
      const current = await tx.shiftTemplate.findFirst({
        where: { id: input.templateId, tenantId: input.tenantId },
      });
      if (!current) throw notFound('Shift template not found');
      beforeName = current.name;
    }
    const duplicate = await tx.shiftTemplate.findFirst({
      where: { tenantId: input.tenantId, name: input.name, ...(input.templateId ? { id: { not: input.templateId } } : {}) },
    });
    if (duplicate) throw conflict('A shift template with this name already exists');

    for (const assignment of assignments) {
      if (!ROLES.includes(assignment.roleSnapshot)) throw badRequest('Invalid assignment role');
      const membership = await tx.tenantMembership.findFirst({
        where: { tenantId: input.tenantId, userId: assignment.userId, status: 'ACTIVE' },
      });
      if (!membership || membership.role !== assignment.roleSnapshot) {
        throw badRequest('Assigned user is not an active member with that role');
      }
    }

    const data = {
      name: input.name,
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      ...(input.daysMask !== undefined ? { daysMask: input.daysMask } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    };
    const template = input.templateId
      ? await tx.shiftTemplate.update({ where: { id: input.templateId }, data })
      : await tx.shiftTemplate.create({
          data: { tenantId: input.tenantId, createdAt: new Date(), ...data },
        });

    if (input.assignments !== undefined) {
      await tx.shiftTemplateAssignment.deleteMany({ where: { templateId: template.id } });
      if (assignments.length > 0) {
        await tx.shiftTemplateAssignment.createMany({
          data: assignments.map((assignment) => ({
            tenantId: input.tenantId,
            templateId: template.id,
            userId: assignment.userId,
            roleSnapshot: assignment.roleSnapshot,
          })),
        });
      }
    }

    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: input.templateId ? 'SHIFT_TEMPLATE_UPDATED' : 'SHIFT_TEMPLATE_CREATED',
      entityType: 'SHIFT_TEMPLATE',
      entityId: template.id,
      before: beforeName ? { name: beforeName } : undefined,
      after: { name: template.name, startMinute: template.startMinute, endMinute: template.endMinute },
      requestId: input.requestId,
    });
    return template;
  });
}

export interface OpenShiftInput extends ActorContext {
  openingCash: number;
  cashierUserId: string;
  templateId?: string;
  rosterUserIds?: string[];
  notes?: string;
  role: Role;
}

export async function openShift(input: OpenShiftInput) {
  requireOwner(input.role);
  if (!Number.isInteger(input.openingCash) || input.openingCash < 0) {
    throw badRequest('Opening cash must be a non-negative integer');
  }
  return db.$transaction(async (tx) => {
    const open = await tx.shift.findFirst({ where: { tenantId: input.tenantId, status: 'OPEN' } });
    if (open) throw conflict('A shift is already open');

    const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
    if (!tenant) throw notFound('Tenant not found');

    const cashier = await tx.tenantMembership.findFirst({
      where: { tenantId: input.tenantId, userId: input.cashierUserId, status: 'ACTIVE' },
    });
    if (!cashier || cashier.role !== 'CASHIER') {
      throw badRequest('Cashier PIC must be an active cashier in this tenant');
    }

    let templateId: string | null = null;
    let templateName: string | null = null;
    let templateAssignments: string[] = [];
    let templateWindow: { startMinute: number; endMinute: number; daysMask: number } | null = null;
    if (input.templateId) {
      const foundTemplate = await tx.shiftTemplate.findFirst({
        where: { id: input.templateId, tenantId: input.tenantId, isActive: true },
        include: { assignments: true },
      });
      if (!foundTemplate) throw badRequest('Shift template not found in this tenant');
      templateId = foundTemplate.id;
      templateName = foundTemplate.name;
      templateAssignments = foundTemplate.assignments.map((assignment) => assignment.userId);
      templateWindow = {
        startMinute: foundTemplate.startMinute,
        endMinute: foundTemplate.endMinute,
        daysMask: foundTemplate.daysMask,
      };
    }

    const rosterIds = [
      ...new Set([input.cashierUserId, ...templateAssignments, ...(input.rosterUserIds ?? [])]),
    ];
    const roster: Array<{ tenantId: string; shiftId: string; userId: string; roleSnapshot: string }> = [];
    for (const userId of rosterIds) {
      const membership = await tx.tenantMembership.findFirst({
        where: { tenantId: input.tenantId, userId, status: 'ACTIVE' },
      });
      if (!membership || !ROLES.includes(membership.role as Role)) {
        throw badRequest(`User ${userId} is not an active member of this tenant`);
      }
      roster.push({ tenantId: input.tenantId, shiftId: '', userId, roleSnapshot: membership.role });
    }

    const warning = templateWindow ? templateWarning(templateWindow, tenant.timezone) : null;
    const shiftDate = businessDate(new Date(), tenant.timezone, tenant.businessDayCutoffHour);
    let shift: Awaited<ReturnType<typeof tx.shift.create>>;
    try {
      shift = await tx.shift.create({
        data: {
          tenantId: input.tenantId,
          cashierUserId: input.cashierUserId,
          templateId,
          businessDate: shiftDate,
          openedByUserId: input.actorUserId ?? '',
          status: 'OPEN',
          openingCash: input.openingCash,
          notes: input.notes?.trim() || null,
        },
      });
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) throw conflict('A shift is already open');
      throw error;
    }

    await tx.shiftRoster.createMany({
      data: roster.map((entry) => ({ ...entry, shiftId: shift.id })),
    });

    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'SHIFT_OPENED',
      entityType: 'SHIFT',
      entityId: shift.id,
      after: {
        openingCash: shift.openingCash,
        businessDate: shiftDate,
        templateId,
        templateName,
        cashierUserId: shift.cashierUserId,
        roster: roster.map((entry) => ({ userId: entry.userId, role: entry.roleSnapshot })),
        warning,
      },
      requestId: input.requestId,
    });
    return { shift, warning };
  });
}

export async function closeShift(
  input: ActorContext & {
    shiftId: string;
    closingCash: number;
    notes?: string;
    role: Role;
  },
) {
  requireOwner(input.role);
  if (!Number.isInteger(input.closingCash) || input.closingCash < 0) {
    throw badRequest('Closing cash must be a non-negative integer');
  }
  return db.$transaction(async (tx) => {
    const shift = await tx.shift.findFirst({
      where: { id: input.shiftId, tenantId: input.tenantId, status: 'OPEN' },
    });
    if (!shift) throw notFound('Open shift not found');

    const now = new Date();
    const cashPayments = await tx.payment.findMany({
      where: {
        tenantId: input.tenantId,
        method: 'CASH',
        status: 'PAID',
        verifiedAt: { gte: shift.openedAt, lt: now },
      },
      select: { amount: true },
    });
    const qrisPayments = await tx.payment.findMany({
      where: {
        tenantId: input.tenantId,
        method: 'QRIS_STATIC',
        status: 'PAID',
        verifiedAt: { gte: shift.openedAt, lt: now },
      },
      select: { amount: true },
    });
    const cashTotal = cashPayments.reduce((s, p) => s + p.amount, 0);
    const qrisTotal = qrisPayments.reduce((s, p) => s + p.amount, 0);
    const expectedCash = shift.openingCash + cashTotal;
    const unsettled = await unsettledSessions(tx, input.tenantId);
    const roster = await tx.shiftRoster.findMany({
      where: { tenantId: input.tenantId, shiftId: shift.id },
      select: { userId: true, roleSnapshot: true },
    });
    const summary = {
      cashSales: cashTotal,
      qrisSales: qrisTotal,
      totalCollected: cashTotal + qrisTotal,
      unsettledSessions: unsettled,
      roster,
    };
    const updated = await tx.shift.updateMany({
      where: { id: shift.id, tenantId: input.tenantId, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: now,
        closedByUserId: input.actorUserId ?? '',
        closingCash: input.closingCash,
        expectedCash,
        variance: input.closingCash - expectedCash,
        notes: input.notes?.trim() || null,
        summary: JSON.stringify(summary),
      },
    });
    if (updated.count !== 1) throw conflict('Shift was closed concurrently');
    const closed = await tx.shift.findUniqueOrThrow({ where: { id: shift.id } });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'SHIFT_CLOSED',
      entityType: 'SHIFT',
      entityId: shift.id,
      before: { status: 'OPEN' },
      after: {
        status: 'CLOSED',
        expectedCash,
        closingCash: input.closingCash,
        variance: input.closingCash - expectedCash,
        unsettledCount: unsettled.length,
        roster,
      },
      requestId: input.requestId,
    });
    return { shift: closed, summary };
  });
}

export async function currentShift(tenantId: string) {
  return db.shift.findFirst({
    where: { tenantId, status: 'OPEN' },
    include: { roster: true, template: true },
    orderBy: { openedAt: 'desc' },
  });
}

export async function listShifts(
  tenantId: string,
  options: { limit?: number; cursor?: string } = {},
) {
  const pageSize = options.limit ?? 100;
  const pageCursor: PageCursor | undefined = decodeCursor(options.cursor);
  const shifts = await db.shift.findMany({
    where: {
      tenantId,
      ...beforeCursor(pageCursor, 'openedAt'),
    },
    include: { roster: true, template: true },
    orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
    take: pageSize + 1,
  });
  const paged = paginate(shifts, pageSize, (shift) => shift.openedAt, (shift) => shift.id);
  return { shifts: paged.items, nextCursor: paged.nextCursor };
}
