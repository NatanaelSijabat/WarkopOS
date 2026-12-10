'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  api,
  newIdempotencyKey,
  post,
  rupiah,
  setTenantTimezone,
  type Category,
} from '@/lib/api';
import { EmptyState, ErrorBox, Loading } from '@/components/ui';

interface MenuResponse {
  table: { id: string; tableNumber: string; displayName: string };
  business: { name: string; timezone: string };
  categories: Category[];
}

interface CartLine {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  notes: string;
}

const SAVED_ORDER_PREFIX = 'warkop-order-';
const SAVED_ORDER_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LINE_QUANTITY = 50;

function readSavedOrderToken(tableToken: string): string | null {
  const key = `${SAVED_ORDER_PREFIX}${tableToken}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) throw new Error('legacy saved order token');
    const { token: statusToken, savedAt } = parsed as { token?: unknown; savedAt?: unknown };
    if (
      typeof statusToken !== 'string' ||
      typeof savedAt !== 'number' ||
      Date.now() - savedAt > SAVED_ORDER_TTL_MS
    ) {
      localStorage.removeItem(key);
      return null;
    }
    return statusToken;
  } catch {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore unavailable storage; the menu remains usable without the shortcut.
    }
    return null;
  }
}

export default function CustomerOrderPage() {
  const { token } = useParams<{ token: string }>();
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    orderNumber: string;
    total: number;
    statusToken: string;
  } | null>(null);
  const [waiterMessage, setWaiterMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [savedStatusToken, setSavedStatusToken] = useState<string | null>(null);
  const orderIntentRef = useRef<{ key: string; fingerprint: string } | null>(null);

  useEffect(() => {
    setSavedStatusToken(readSavedOrderToken(token));
  }, [token]);

  useEffect(() => {
    setError(null);
    api<MenuResponse>(`/public/tables/${encodeURIComponent(token)}/menu`)
      .then((value) => {
        setTenantTimezone(value.business.timezone);
        setMenu(value);
      })
      .catch(setError);
  }, [token, reloadKey]);

  const total = useMemo(() => cart.reduce((sum, line) => sum + line.price * line.quantity, 0), [cart]);

  function add(line: CartLine) {
    setCart((current) => {
      const existing = current.find((item) => item.menuItemId === line.menuItemId);
      if (existing) {
        return current.map((item) =>
          item.menuItemId === line.menuItemId
            ? { ...item, quantity: Math.min(MAX_LINE_QUANTITY, item.quantity + 1) }
            : item,
        );
      }
      return [...current, { ...line, quantity: 1 }];
    });
  }

  function changeQuantity(id: string, delta: number) {
    setCart((current) =>
      current
        .map((item) =>
          item.menuItemId === id
            ? { ...item, quantity: Math.min(MAX_LINE_QUANTITY, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  async function submit() {
    if (!cart.length) return;
    setBusy(true);
    setError(null);
    const items = cart.map((line) => ({
      menuItemId: line.menuItemId,
      quantity: line.quantity,
      notes: line.notes || undefined,
    }));
    const fingerprint = JSON.stringify({
      notes: notes || null,
      items: items
        .map((line) => ({ ...line, notes: line.notes ?? null }))
        .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId)),
    });
    if (!orderIntentRef.current || orderIntentRef.current.fingerprint !== fingerprint) {
      orderIntentRef.current = { key: newIdempotencyKey('order'), fingerprint };
    }
    const idempotencyKey = orderIntentRef.current.key;
    try {
      const response = await post<{
        order: { orderNumber: string; total: number };
        statusToken: string;
      }>(`/public/tables/${encodeURIComponent(token)}/orders`, {
        source: 'CUSTOMER_QR',
        notes,
        idempotencyKey,
        items,
      });
      orderIntentRef.current = null;
      setResult({
        orderNumber: response.order.orderNumber,
        total: response.order.total,
        statusToken: response.statusToken,
      });
      if (response.statusToken) {
        localStorage.setItem(
          `${SAVED_ORDER_PREFIX}${token}`,
          JSON.stringify({ token: response.statusToken, savedAt: Date.now() }),
        );
        setSavedStatusToken(response.statusToken);
      }
      setCart([]);
      setNotes('');
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function callWaiter() {
    try {
      await post(`/public/tables/${encodeURIComponent(token)}/call-waiter`, {});
      setWaiterMessage('Panggilan terkirim. Waiter akan segera datang.');
    } catch (cause) {
      setWaiterMessage(cause instanceof ApiError ? cause.message : 'Gagal memanggil waiter.');
    }
  }

  if (error && !menu) return <div className="mx-auto max-w-2xl p-6"><ErrorBox error={error} onRetry={() => setReloadKey((k) => k + 1)} /></div>;
  if (!menu) return <div className="mx-auto max-w-2xl p-6"><Loading label="Membuka menu…" /></div>;

  return (
    <main className="min-h-screen pb-40 lg:pb-10">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div>
            <p className="text-xs text-muted">{menu.business.name}</p>
            <h1 className="text-lg font-bold">{menu.table.displayName}</h1>
          </div>
          <button className="btn-secondary !py-2 !text-xs" onClick={callWaiter}>
            Panggil waiter
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {waiterMessage && (
          <p className="mb-4 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">{waiterMessage}</p>
        )}
        {!result && savedStatusToken && (
          <div className="card mb-5 flex flex-wrap items-center justify-between gap-2 border-brand-200 bg-brand-50/50 p-4">
            <p className="text-sm font-medium">Anda memiliki pesanan sebelumnya pada meja ini.</p>
            <div className="flex gap-2">
              <Link href={`/o/${savedStatusToken}`} className="btn-primary !py-1.5 !text-xs">Lihat status</Link>
              <button
                className="btn-ghost !py-1.5 !text-xs"
                onClick={() => {
                  localStorage.removeItem(`${SAVED_ORDER_PREFIX}${token}`);
                  setSavedStatusToken(null);
                }}
              >
                Hapus
              </button>
            </div>
          </div>
        )}
        {result && (
          <div className="card animate-in mb-6 flex flex-wrap items-center justify-between gap-3 border-emerald-200 bg-emerald-50/60 p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                Pesanan terkirim
              </p>
              <p className="mt-1 text-lg font-bold">{result.orderNumber}</p>
              <p className="text-sm text-muted">{rupiah(result.total)} · status menunggu dapur</p>
            </div>
            <Link
              href={`/o/${result.statusToken}`}
              className="btn-secondary !py-2 !text-xs"
            >
              Lihat status pesanan →
            </Link>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <section>
            <h2 className="mb-4 text-xl font-bold">Menu</h2>
            {menu.categories.length === 0 && <EmptyState title="Menu belum tersedia" hint="Silakan panggil waiter." />}
            <div className="space-y-7">
              {menu.categories.map((category) => (
                <div key={category.id}>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted">
                    {category.name}
                    <span className="h-px flex-1 bg-line" />
                  </h3>
                  {category.items.length === 0 ? (
                    <p className="text-sm text-muted">Belum ada item di kategori ini.</p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {category.items.map((item) => (
                        <div key={item.id} className={`card p-4 ${!item.isAvailable ? 'opacity-60' : ''}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold">{item.name}</p>
                              <p className="mt-0.5 text-xs text-muted">{item.description || '—'}</p>
                              <p className="mt-2 text-sm font-bold text-brand-700">{rupiah(item.price)}</p>
                            </div>
                            <button
                              className="btn-primary !rounded-lg !px-3 !py-1.5 !text-xs"
                              disabled={!item.isAvailable}
                              onClick={() =>
                                add({
                                  menuItemId: item.id,
                                  name: item.name,
                                  price: item.price,
                                  quantity: 1,
                                  notes: '',
                                })
                              }
                            >
                              {item.isAvailable ? '+ Tambah' : 'Habis'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <aside className="block">
            <CartPanel
              cart={cart}
              notes={notes}
              setNotes={setNotes}
              total={total}
              busy={busy}
              error={error && menu ? error : null}
              changeQuantity={changeQuantity}
              setCartNotes={(id, value) =>
                setCart((current) =>
                  current.map((item) =>
                    item.menuItemId === id ? { ...item, notes: value } : item,
                  ),
                )
              }
              submit={submit}
            />
          </aside>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{cart.reduce((s, l) => s + l.quantity, 0)} item</p>
            <p className="font-bold">{rupiah(total)}</p>
          </div>
          <button className="btn-primary" disabled={!cart.length || busy} onClick={submit}>
            Kirim pesanan
          </button>
        </div>
      </div>
    </main>
  );
}

function CartPanel({
  cart,
  notes,
  setNotes,
  total,
  busy,
  error,
  changeQuantity,
  setCartNotes,
  submit,
}: {
  cart: CartLine[];
  notes: string;
  setNotes: (value: string) => void;
  total: number;
  busy: boolean;
  error: unknown;
  changeQuantity: (id: string, delta: number) => void;
  setCartNotes: (id: string, value: string) => void;
  submit: () => void;
}) {
  return (
    <div className="card p-5 lg:sticky lg:top-20">
      <h2 className="text-base font-bold">Keranjang</h2>
      {error !== null && <div className="mt-3"><ErrorBox error={error} /></div>}
      {cart.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Belum ada item. Pilih menu di sebelah kiri.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {cart.map((line) => (
            <div key={line.menuItemId} className="rounded-xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{line.name}</p>
                <p className="text-sm font-bold">{rupiah(line.price * line.quantity)}</p>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button className="btn-secondary !px-2.5 !py-1" onClick={() => changeQuantity(line.menuItemId, -1)}>−</button>
                <span className="w-6 text-center text-sm font-semibold">{line.quantity}</span>
                <button className="btn-secondary !px-2.5 !py-1" disabled={line.quantity >= MAX_LINE_QUANTITY} onClick={() => changeQuantity(line.menuItemId, 1)}>+</button>
              </div>
              <input
                className="input mt-2 !py-1.5 !text-xs"
                placeholder="Catatan, mis. less sugar"
                value={line.notes}
                onChange={(e) => setCartNotes(line.menuItemId, e.target.value)}
              />
            </div>
          ))}
        </div>
      )}
      <div className="mt-4">
        <label className="label" htmlFor="order-notes">Catatan pesanan</label>
        <textarea
          id="order-notes"
          className="input min-h-16 resize-y"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Contoh: bukan es"
        />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
        <span className="text-sm text-muted">Total sementara</span>
        <span className="text-lg font-bold">{rupiah(total)}</span>
      </div>
      <p className="mt-1 text-[11px] text-muted">Total akhir dihitung ulang oleh sistem.</p>
      <button className="btn-primary mt-4 w-full" disabled={!cart.length || busy} onClick={submit}>
        {busy ? 'Mengirim…' : 'Kirim pesanan'}
      </button>
      <Link href="/login" className="mt-3 block text-center text-xs text-muted hover:text-ink">
        Saya staf, buka dashboard →
      </Link>
    </div>
  );
}
