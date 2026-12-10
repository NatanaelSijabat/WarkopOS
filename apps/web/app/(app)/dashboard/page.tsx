'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, dateTime, rupiah, type Bill, type Me, type Order, type Shift } from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Money, PageHeader, StatusBadge } from '@/components/ui';

interface Overview {
  today: string;
  sales: { collected: number; cash: number; qris: number; transactionCount: number; paidSessionCount: number; outstanding: number };
  counts: { tables: number; openSessions: number; activeOrders: number; members: number; items: number };
  openShift: { id: string; openedAt: string } | null;
}

const quickLinks = [
  { href: '/orders', label: 'Lihat pesanan', hint: 'Antrean dapur & waiter' },
  { href: '/tables', label: 'Status meja', hint: 'Sesi aktif per meja' },
  { href: '/bills', label: 'Kasir & bill', hint: 'Terima pembayaran', roles: ['OWNER', 'MANAGER', 'CASHIER'] },
  { href: '/menu', label: 'Kelola menu', hint: 'Harga & ketersediaan', roles: ['OWNER', 'MANAGER'] },
  { href: '/reports', label: 'Laporan', hint: 'Penjualan & shift', roles: ['OWNER', 'MANAGER'] },
];

export default function DashboardPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [bills, setBills] = useState<Array<{ sessionId: string; table: string; balance: number }>>([]);
  const [shift, setShift] = useState<Shift | null>(null);
  const [error, setError] = useState<unknown>(null);
  const router = useRouter();

  useEffect(() => {
    api<Me>('/auth/me')
      .then((value) => {
        setMe(value);
        return Promise.all([
          value.role === 'OWNER' || value.role === 'MANAGER' || value.role === 'WAITER' || value.role === 'KITCHEN'
            ? api<{ orders: Order[] }>('/staff/orders?limit=6')
            : Promise.resolve({ orders: [] as Order[] }),
          value.role === 'OWNER' || value.role === 'MANAGER'
            ? api<Overview>('/owner/overview')
            : Promise.resolve(null),
          value.role === 'OWNER' || value.role === 'MANAGER' || value.role === 'CASHIER'
            ? api<{ bills: Array<{ sessionId: string; table: string; balance: number }> }>('/cashier/bills')
            : Promise.resolve(null),
          value.role === 'OWNER' || value.role === 'MANAGER' || value.role === 'CASHIER'
            ? api<{ shift: Shift | null }>('/cashier/shifts/current')
            : Promise.resolve(null),
        ]);
      })
      .then(([orderData, overviewData, billData, shiftData]) => {
        setOrders(orderData.orders);
        setOverview(overviewData);
        setBills(billData?.bills ?? []);
        setShift(shiftData?.shift ?? null);
      })
      .catch((cause) => {
        if (cause instanceof Error && cause.message.includes('Authentication')) router.replace('/login');
        else setError(cause);
      });
  }, [router]);

  if (error) return <ErrorBox error={error} />;
  if (!me) return <Loading label="Menyiapkan ringkasan…" />;

  const links = quickLinks.filter((item) => !item.roles || item.roles.includes(me.role));
  const todayLabel = overview?.today ?? '';

  return (
    <>
      <PageHeader
        title={`Halo, ${me.user.name.split(' ')[0]}`}
        subtitle={`${me.tenant.name} · ${todayLabel || 'hari ini'} · status operasional terkini`}
      />

      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Penjualan hari ini" value={rupiah(overview.sales.collected)} accent />
          <Stat label="Transaksi" value={String(overview.sales.paidSessionCount)} />
          <Stat label="Meja aktif" value={`${overview.counts.openSessions} / ${overview.counts.tables}`} />
          <Stat label="Pesanan berjalan" value={String(overview.counts.activeOrders)} />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-bold">Pesanan terbaru</h2>
            <Link href="/orders" className="text-xs font-semibold text-brand-600">Lihat semua →</Link>
          </div>
          {orders.length === 0 ? (
            <EmptyState title="Belum ada pesanan" hint="Pesanan baru akan muncul di sini secara otomatis." />
          ) : (
            <div className="space-y-2">
              {orders.map((order) => (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2.5">
                  <div>
                    <p className="text-sm font-semibold">{order.orderNumber}</p>
                    <p className="text-xs text-muted">{order.table} · {order.items.length} item{order.total !== null ? ` · ${rupiah(order.total)}` : ''}</p>
                  </div>
                  <StatusBadge status={order.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6">
          {(me.role === 'OWNER' || me.role === 'MANAGER' || me.role === 'CASHIER') && (
            <section className="card p-5">
              <h2 className="mb-3 font-bold">Kasir</h2>
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-muted">Shift berjalan</span>
                {shift ? <StatusBadge status="OPEN" /> : <span className="text-xs text-muted">Belum dibuka</span>}
              </div>
              {shift && <p className="text-xs text-muted">Dibuka {dateTime(shift.openedAt)}</p>}
              <div className="mt-4 space-y-2">
                {bills.filter((bill) => bill.balance > 0).slice(0, 3).map((bill) => (
                  <Link
                    key={bill.sessionId}
                    href={`/bills?session=${bill.sessionId}`}
                    className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm hover:bg-slate-100"
                  >
                    <span>{bill.table}</span>
                    <Money value={bill.balance} className="font-semibold text-brand-700" />
                  </Link>
                ))}
                {bills.filter((bill) => bill.balance > 0).length === 0 && (
                  <p className="text-sm text-muted">Tidak ada bill terbuka.</p>
                )}
              </div>
              <Link href="/bills" className="btn-secondary mt-4 w-full !py-2 !text-xs">Buka kasir →</Link>
            </section>
          )}
          <section className="card p-5">
            <h2 className="mb-3 font-bold">Akses cepat</h2>
            <div className="grid grid-cols-2 gap-2">
              {links.map((link) => (
                <Link key={link.href} href={link.href} className="rounded-xl border border-line p-3 hover:border-brand-300 hover:bg-brand-50/50">
                  <p className="text-sm font-semibold">{link.label}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{link.hint}</p>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="card p-5">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${accent ? 'text-brand-700' : ''}`}>{value}</p>
    </div>
  );
}
