'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  dateTime,
  newIdempotencyKey,
  patch,
  post,
  rupiah,
  type Me,
  type Order,
} from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, Pagination, StatusBadge, useNotice, usePaged } from '@/components/ui';

interface StaffTable {
  id: string;
  displayName: string;
  tableNumber: string;
  status: string;
  openSession: { id: string; balance: number } | null;
}
interface StaffMenu {
  categories: Array<{
    id: string;
    name: string;
    items: Array<{ id: string; name: string; price: number; isAvailable: boolean; station: string }>;
  }>;
}

type Filter = 'ACTIVE' | 'ALL' | 'READY' | 'DONE';

export default function OrdersPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('ACTIVE');
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const notice = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const meData = await api<Me>('/auth/me');
      const orderData = ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN'].includes(meData.role)
        ? await api<{ orders: Order[] }>('/staff/orders?limit=200')
        : { orders: [] as Order[] };
      setMe(meData);
      setOrders(orderData.orders);
      setError(null);
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 8000);
    return () => clearInterval(timer);
  }, [load]);

  const visible = orders.filter((order) => {
    if (filter === 'ALL') return true;
    if (filter === 'READY') return order.status === 'READY';
    if (filter === 'DONE') return ['SERVED', 'CANCELLED'].includes(order.status);
    return ['SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY'].includes(order.status);
  });
  const paged = usePaged(filter === 'ACTIVE' ? [] : visible, 20);
  const listItems = filter === 'ACTIVE' ? visible : paged.pageItems;
  const active = orders.find((order) => order.id === selected) ?? visible[0] ?? null;

  async function changeStatus(order: Order, status: string) {
    try {
      await patch(`/staff/orders/${order.id}/status`, { status });
      notice.ok(`${order.orderNumber} → ${status.replaceAll('_', ' ')}`);
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function cancel(order: Order) {
    const reason = window.prompt('Alasan pembatalan:', 'Salah pesan');
    if (!reason) return;
    try {
      await post(`/staff/orders/${order.id}/cancel`, { reason });
      notice.ok('Pesanan dibatalkan');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;
  if (loading && !me) return <Loading label="Memuat pesanan…" />;
  if (!me) return <Loading />;

  const canManage = ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN'].includes(me.role);
  const canCreate = ['OWNER', 'MANAGER', 'WAITER'].includes(me.role);

  return (
    <>
      <PageHeader
        title="Pesanan"
        subtitle="Pesanan pelanggan dan waiter dalam satu antrean."
        action={canCreate ? <button className="btn-primary" onClick={() => setCreating(true)}>+ Pesanan baru</button> : undefined}
      />
      {creating && (
        <CreateOrder
          onClose={() => setCreating(false)}
          onCreated={async () => {
            setCreating(false);
            await load();
            notice.ok('Pesanan waiter berhasil dibuat');
          }}
          onError={notice.fail}
        />
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {([
          ['ACTIVE', 'Berjalan'],
          ['READY', 'Siap'],
          ['DONE', 'Selesai'],
          ['ALL', 'Semua'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            className={`badge !px-3 !py-1.5 ${filter === value ? 'bg-brand-600 text-white' : 'bg-white text-muted ring-1 ring-line'}`}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <div className="card divide-y divide-line">
          {visible.length === 0 ? (
            <EmptyState title="Tidak ada pesanan" hint="Pesanan baru akan muncul otomatis setiap beberapa detik." />
          ) : (
            listItems.map((order) => (
              <button
                key={order.id}
                onClick={() => setSelected(order.id)}
                className={`block w-full px-4 py-3 text-left transition ${active?.id === order.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{order.table}</span>
                  <StatusBadge status={order.status} />
                </div>
                <p className="mt-1 text-xs text-muted">{order.orderNumber} · {order.items.length} item{order.total !== null ? ` · ${rupiah(order.total)}` : ''}</p>
              </button>
            ))
          )}
          {filter !== 'ACTIVE' && visible.length > 0 && (
            <Pagination
              page={paged.page}
              setPage={paged.setPage}
              totalPages={paged.totalPages}
              total={paged.total}
              start={paged.start}
              pageSize={20}
            />
          )}
        </div>

        <div className="card p-5">
          {!active ? (
            <EmptyState title="Pilih pesanan" hint="Pilih salah satu pesanan untuk melihat detailnya." />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{active.orderNumber}</h2>
                  <p className="text-xs text-muted">{active.table} · {dateTime(active.createdAt)} · {active.source.replaceAll('_', ' ')}</p>
                </div>
                <StatusBadge status={active.status} />
              </div>
              <div className="mt-5 divide-y divide-line border-y border-line">
                {active.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3 py-2.5 text-sm">
                    <div>
                      <p className="font-medium">{item.quantity}× {item.name}</p>
                      {item.notes && <p className="text-xs text-muted">{item.notes}</p>}
                    </div>
                    {item.lineTotal !== null && <span className="font-semibold">{rupiah(item.lineTotal)}</span>}
                  </div>
                ))}
              </div>
              {active.notes && <p className="mt-3 text-sm text-muted">Catatan: {active.notes}</p>}
              {active.total !== null && (
                <div className="mt-3 flex justify-end text-base font-bold">Total {rupiah(active.total)}</div>
              )}

              {canManage && !['SERVED', 'CANCELLED'].includes(active.status) && (
                <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                  {active.status === 'SUBMITTED' && (
                    <button className="btn-secondary !py-2 !text-xs" onClick={() => void changeStatus(active, 'ACCEPTED')}>Terima</button>
                  )}
                  {['SUBMITTED', 'ACCEPTED'].includes(active.status) && (
                    <button className="btn-primary !py-2 !text-xs" onClick={() => void changeStatus(active, 'PREPARING')}>Mulai buat</button>
                  )}
                  {active.status === 'PREPARING' && (
                    <button className="btn-primary !py-2 !text-xs" onClick={() => void changeStatus(active, 'READY')}>Siap disajikan</button>
                  )}
                  {active.status === 'READY' && (
                    <button className="btn-primary !py-2 !text-xs" onClick={() => void changeStatus(active, 'SERVED')}>Tandai tersaji</button>
                  )}
                  {['SUBMITTED', 'ACCEPTED', 'PREPARING'].includes(active.status) && (
                    <button className="btn-danger !py-2 !text-xs" onClick={() => void cancel(active)}>Batalkan</button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}

function CreateOrder({
  onClose,
  onCreated,
  onError,
}: {
  onClose: () => void;
  onCreated: () => void;
  onError: (error: unknown) => void;
}) {
  const [tables, setTables] = useState<StaffTable[]>([]);
  const [menu, setMenu] = useState<StaffMenu | null>(null);
  const [tableId, setTableId] = useState('');
  const [lines, setLines] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const submitIntentRef = useRef<{ key: string; fingerprint: string } | null>(null);

  useEffect(() => {
    Promise.all([api<{ tables: StaffTable[] }>('/staff/tables'), api<StaffMenu>('/staff/menu')])
      .then(([tableData, menuData]) => {
        setTables(tableData.tables);
        setMenu(menuData);
        setTableId(tableData.tables[0]?.id ?? '');
      })
      .catch((cause) => onErrorRef.current(cause));
  }, []);

  const selected = Object.entries(lines).filter(([, qty]) => qty > 0);
  const total = selected.reduce((sum, [id, qty]) => {
    const item = menu?.categories.flatMap((category) => category.items).find((i) => i.id === id);
    return sum + (item?.price ?? 0) * qty;
  }, 0);

  async function submit() {
    if (!tableId || selected.length === 0) return;
    setBusy(true);
    try {
      const items = selected
        .map(([menuItemId, quantity]) => ({ menuItemId, quantity }))
        .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId));
      const fingerprint = JSON.stringify({ tableId, notes: notes || null, items });
      if (!submitIntentRef.current || submitIntentRef.current.fingerprint !== fingerprint) {
        submitIntentRef.current = { key: newIdempotencyKey('waiter'), fingerprint };
      }
      await post('/staff/orders', {
        tableId,
        source: 'WAITER',
        notes: notes || undefined,
        idempotencyKey: submitIntentRef.current.key,
        items,
      });
      submitIntentRef.current = null;
      onCreated();
    } catch (cause) {
      onError(cause);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card animate-in mb-6 border-brand-200 bg-brand-50/30 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Pesanan baru (waiter)</h2>
        <button className="btn-ghost !py-1 !text-xs" onClick={onClose}>Tutup ✕</button>
      </div>
      {!menu ? (
        <Loading label="Memuat meja dan menu…" />
      ) : (
        <>
          <div className="mt-4 max-w-sm">
            <label className="label">Meja</label>
            <select className="input" value={tableId} onChange={(e) => setTableId(e.target.value)}>
              {tables.map((table) => (
                <option key={table.id} value={table.id}>{table.displayName} · {table.status}</option>
              ))}
            </select>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {menu.categories.flatMap((category) => category.items).map((item) => (
              <div key={item.id} className="rounded-xl border border-line bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{item.name}</p>
                    <p className="text-xs text-muted">{rupiah(item.price)}</p>
                  </div>
                  <button
                    className="btn-secondary !px-2 !py-1 !text-xs"
                    disabled={!item.isAvailable}
                    onClick={() => setLines((current) => ({ ...current, [item.id]: (current[item.id] ?? 0) + 1 }))}
                  >
                    {item.isAvailable ? '+ Tambah' : 'Habis'}
                  </button>
                </div>
                {(lines[item.id] ?? 0) > 0 && (
                  <button
                    className="mt-2 text-xs font-semibold text-brand-700"
                    onClick={() => setLines((current) => ({ ...current, [item.id]: Math.max(0, (current[item.id] ?? 0) - 1) }))}
                  >
                    − Kurangi ({lines[item.id]})
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label className="label">Catatan</label>
              <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <button className="btn-primary" disabled={busy || !selected.length} onClick={() => void submit()}>
              {busy ? 'Menyimpan…' : `Kirim · ${rupiah(total)}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
