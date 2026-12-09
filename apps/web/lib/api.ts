export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function csrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/(?:^|;\s*)warkop_csrf=([^;]+)/);
  return match?.[1] ?? '';
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? 'GET';
  const headers: Record<string, string> = {
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = csrfToken();
    if (token) headers['x-csrf-token'] = token;
  }
  const response = await fetch(`/api${path}`, { ...init, credentials: 'same-origin', headers });
  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Server returned an unreadable response');
  }
  if (!response.ok) {
    const envelope = payload as { error?: { code?: string; message?: string; details?: unknown } };
    throw new ApiError(
      response.status,
      envelope.error?.code ?? 'UNKNOWN',
      envelope.error?.message ?? 'Request failed',
      envelope.error?.details,
    );
  }
  return payload as T;
}

export const post = <T>(path: string, body: unknown = {}) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T>(path: string, body: unknown) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

export function rupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

let tenantTimezone = 'Asia/Jakarta';
export function setTenantTimezone(timezone: string | null | undefined): void {
  if (timezone) tenantTimezone = timezone;
}
export function getTenantTimezone(): string {
  return tenantTimezone;
}

export function dateTime(iso: string | null | undefined, timezone = tenantTimezone): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function today(timezone = tenantTimezone): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function newIdempotencyKey(prefix: string): string {
  const random =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export interface Me {
  user: { id: string; name: string; email: string };
  role: 'OWNER' | 'MANAGER' | 'WAITER' | 'KITCHEN' | 'CASHIER';
  tenantId: string;
  tenant: { id: string; name: string; timezone: string };
  memberships: Array<{ tenantId: string; tenantName: string; role: string }>;
}

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  notes: string | null;
  lineTotal: number;
  station: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: string;
  source: string;
  notes: string | null;
  subtotal: number;
  total: number;
  createdAt: string;
  updatedAt: string;
  table: string;
  items: OrderItem[];
}

export interface Bill {
  sessionId: string;
  sessionStatus: string;
  table: { id: string; tableNumber: string; displayName: string };
  openedAt: string;
  closedAt: string | null;
  orders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    source: string;
    total: number;
    createdAt: string;
    items: Array<Pick<OrderItem, 'id' | 'name' | 'quantity' | 'notes' | 'lineTotal'>>;
  }>;
  payments: Array<{
    id: string;
    method: string;
    status: string;
    amount: number;
    amountTendered: number | null;
    changeDue: number | null;
    verifiedAt: string | null;
    note: string | null;
    createdAt: string;
  }>;
  total: number;
  paid: number;
  pending: number;
  balance: number;
}

export interface AdminTable {
  id: string;
  tableNumber: string;
  displayName: string;
  status: string;
  tokenActive: boolean;
  createdAt: string;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  isAvailable: boolean;
  station: string;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  items: MenuItem[];
}

export interface Shift {
  id: string;
  cashierUserId: string;
  status: string;
  openedAt: string;
  openingCash: number;
  closedAt: string | null;
  closingCash: number | null;
  expectedCash: number | null;
  variance: number | null;
  summary: string | null;
}
