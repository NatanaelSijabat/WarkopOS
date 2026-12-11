import { z } from 'zod';
import { ORDER_STATUSES, ROLES } from './config';

export const emailSchema = z.string().trim().toLowerCase().email().max(200);
export const idSchema = z.string().min(1).max(100);
export const idempotencySchema = z.string().min(8).max(128);
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(8).max(200),
});

export const orderLineSchema = z.object({
  menuItemId: idSchema,
  quantity: z.number().int().min(1).max(50),
  notes: z.string().max(300).optional(),
});

export const createOrderSchema = z.object({
  sessionId: idSchema.nullish().transform((v) => v ?? undefined),
  tableId: idSchema.nullish().transform((v) => v ?? undefined),
  source: z.enum(['CUSTOMER_QR', 'WAITER']),
  notes: z.string().max(500).nullish().transform((v) => v ?? undefined),
  idempotencyKey: idempotencySchema,
  items: z.array(orderLineSchema).min(1).max(100),
});

export const statusChangeSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().max(300).optional(),
});

export const cancelSchema = z.object({ reason: z.string().min(1).max(300) });
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(8).max(200),
  newPassword: z.string().min(8).max(200),
});

export const paymentSchema = z.object({
  sessionId: idSchema,
  method: z.enum(['CASH', 'QRIS_STATIC']),
  amountTendered: z.number().int().min(0).optional(),
  externalReference: z.string().max(200).optional(),
  note: z.string().max(300).optional(),
  idempotencyKey: idempotencySchema,
});

export const verifySchema = z.object({
  reason: z.string().max(300).optional(),
  idempotencyKey: idempotencySchema.optional(),
});

export const shiftAssignmentSchema = z.object({
  userId: idSchema,
  roleSnapshot: z.enum(ROLES),
});
export const shiftTemplateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(0).max(1439),
  daysMask: z.number().int().min(0).max(127).optional(),
  isActive: z.boolean().optional(),
  assignments: z.array(shiftAssignmentSchema).max(100).optional(),
});
export const shiftTemplateUpdateSchema = shiftTemplateSchema.partial();

export const shiftOpenSchema = z.object({
  openingCash: z.number().int().min(0),
  cashierUserId: idSchema,
  templateId: idSchema.optional(),
  rosterUserIds: z.array(idSchema).max(100).optional(),
  notes: z.string().max(500).optional(),
});
export const shiftCloseSchema = z.object({
  closingCash: z.number().int().min(0),
  notes: z.string().max(500).optional(),
});

export const tableSchema = z.object({
  tableNumber: z.string().trim().min(1).max(30),
  displayName: z.string().trim().min(1).max(80),
});
export const tableUpdateSchema = tableSchema.partial();

export const categorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
});

export const menuItemSchema = z.object({
  categoryId: idSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  price: z.number().int().min(0).max(100_000_000),
  isAvailable: z.boolean().optional(),
  station: z.string().trim().min(1).max(40).optional(),
  imageUrl: z.string().url().max(500).optional(),
});
export const menuItemUpdateSchema = menuItemSchema.partial();

export const memberSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1).max(120).optional(),
  displayName: z.string().trim().min(1).max(120),
  password: z.string().min(8).max(200).optional(),
  role: z.enum(ROLES),
});
export const memberUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const settingsSchema = z.object({
  requireOrderServedBeforeSessionClose: z.boolean().optional(),
  qrisMerchantName: z.string().max(100).optional(),
  qrisStaticPayload: z.string().max(2000).optional(),
  qrisInstructions: z.string().max(1000).optional(),
  timezone: z.string().max(64).optional(),
  businessDayCutoffHour: z.number().int().min(0).max(23).optional(),
});

export const reportQuerySchema = z.object({ from: dateSchema, to: dateSchema });
export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  cursor: z.string().max(500).optional(),
});
export const auditQuerySchema = paginationSchema.extend({
  action: z.string().max(80).optional(),
});
