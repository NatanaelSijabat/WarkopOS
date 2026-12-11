const ERROR_TRANSLATIONS: Array<[RegExp, string]> = [
  [/already awaiting verification/i, 'Masih ada pembayaran QRIS yang menunggu verifikasi. Selesaikan atau tolak dulu.'],
  [/at least equal to the bill/i, 'Uang tunai harus minimal sama dengan total tagihan.'],
  [/invalid email or password/i, 'Email atau kata sandi salah.'],
  [/no outstanding balance/i, 'Tagihan ini sudah lunas.'],
  [/bill changed after payment/i, 'Tagihan berubah setelah pembayaran dibuat. Periksa ulang sebelum verifikasi.'],
  [/session is closed/i, 'Sesi meja sudah ditutup.'],
  [/cannot cancel an order with recorded/i, 'Pesanan tidak bisa dibatalkan karena sudah ada pembayaran.'],
  [/too many failed login attempts/i, 'Terlalu banyak percobaan masuk gagal. Tunggu sebentar lalu coba lagi.'],
  [/cross-origin request rejected|invalid csrf token/i, 'Sesi keamanan berakhir. Muat ulang halaman lalu coba lagi.'],
  [/nama staf sudah digunakan/i, 'Nama staf sudah digunakan di tenant ini. Pilih nama lain.'],
  [/user is already a member/i, 'Email ini sudah menjadi anggota tenant ini.'],
];

export function friendlyMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : 'Terjadi masalah. Coba lagi.';
  }
  for (const [pattern, message] of ERROR_TRANSLATIONS) {
    if (pattern.test(error.message)) return message;
  }
  if (error.code === 'VALIDATION_ERROR' || error.code === 'BAD_REQUEST') {
    return 'Data tidak valid. Periksa kembali isian Anda.';
  }
  if (error.code === 'FORBIDDEN') return 'Anda tidak memiliki akses untuk aksi ini.';
  if (error.code === 'NOT_FOUND') return 'Data tidak ditemukan.';
  if (error.code === 'CONFLICT') return 'Data berubah atau bentrok. Muat ulang lalu coba lagi.';
  return error.message;
}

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

const TENANT_STORAGE_KEY = 'warkop-tenant-id';

export function getSelectedTenantId(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(TENANT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSelectedTenantId(tenantId: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (tenantId) window.localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
    else window.localStorage.removeItem(TENANT_STORAGE_KEY);
  } catch {
    // Storage is optional; the primary tenant remains the fallback.
  }
}

function apiPath(path: string): string {
  const selected = getSelectedTenantId();
  if (!selected || path.startsWith('/public/') || path === '/auth/login') return `/api${path}`;
  const separator = path.includes('?') ? '&' : '?';
  return `/api${path}${separator}tenant=${encodeURIComponent(selected)}`;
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
  const response = await fetch(apiPath(path), { ...init, credentials: 'same-origin', headers });
  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Server returned an unreadable response');
  }
  if (!response.ok) {
    const envelope = (payload && typeof payload === 'object' ? payload : {}) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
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

export function rupiah(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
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
  unitPrice: number | null;
  notes: string | null;
  lineTotal: number | null;
  station: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: string;
  source: string;
  notes: string | null;
  subtotal: number | null;
  total: number | null;
  financialsRedacted?: boolean;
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

export interface ShiftRosterEntry {
  userId: string;
  roleSnapshot: string;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  startMinute: number;
  endMinute: number;
  daysMask: number;
  isActive: boolean;
  assignments: ShiftRosterEntry[];
}

export interface Shift {
  id: string;
  tenantId: string;
  cashierUserId: string;
  templateId: string | null;
  businessDate: string | null;
  openedByUserId: string;
  closedByUserId: string | null;
  status: string;
  openedAt: string;
  openingCash: number;
  closedAt: string | null;
  closingCash: number | null;
  expectedCash: number | null;
  variance: number | null;
  roster: ShiftRosterEntry[];
  template: ShiftTemplate | null;
  summary: string | null;
}
