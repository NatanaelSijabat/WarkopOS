export const ROLES = ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN', 'CASHIER'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  WAITER: 'Waiter',
  KITCHEN: 'Kitchen / Barista',
  CASHIER: 'Cashier',
};

export const ORDER_STATUSES = [
  'SUBMITTED',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'SERVED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Proposed state machine. ACCEPTED is configurable (see tenant settings). */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  SUBMITTED: ['ACCEPTED', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED'],
  SERVED: [],
  CANCELLED: [],
};

export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  'SUBMITTED',
  'ACCEPTED',
  'PREPARING',
  'READY',
];

export function canManageOrders(role: Role): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'WAITER' || role === 'KITCHEN';
}

export function canVerifyPayment(role: Role): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'CASHIER';
}

export function canConfigure(role: Role): boolean {
  return role === 'OWNER' || role === 'MANAGER';
}

export interface TenantSettings {
  singleOpenSessionPerTable: boolean;
  allowOrderBeforeAcceptance: boolean;
  allowSplitPayment: boolean;
  requireOrderServedBeforeSessionClose: boolean;
  qrisMerchantName: string;
  qrisStaticPayload: string;
  qrisInstructions: string;
}

export const DEFAULT_SETTINGS: TenantSettings = {
  // Unvalidated defaults; change after discovery.
  singleOpenSessionPerTable: true,
  allowOrderBeforeAcceptance: true,
  allowSplitPayment: false,
  requireOrderServedBeforeSessionClose: false,
  qrisMerchantName: 'Warkop',
  qrisStaticPayload: '',
  qrisInstructions:
    'Scan QRIS statis di kasir, bayar sesuai nominal, lalu tunjukkan bukti pembayaran ke kasier untuk diverifikasi.',
};

export function parseSettings(raw: string | null | undefined): TenantSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(parsed as Partial<TenantSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export const COOKIE_NAME = 'warkop_session';
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
