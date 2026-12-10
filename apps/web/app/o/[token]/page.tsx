'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, dateTime, rupiah, setTenantTimezone } from '@/lib/api';
import { ErrorBox, Loading, StatusBadge } from '@/components/ui';

interface PublicOrder {
  order: {
    orderNumber: string;
    status: string;
    notes: string | null;
    total: number;
    createdAt: string;
    table: string;
    items: Array<{ name: string; quantity: number; notes: string | null; lineTotal: number }>;
  };
  businessTimezone: string;
}

function findMenuTokenForOrder(statusToken: string): string | null {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith('warkop-order-')) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      let savedToken = raw;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed === 'object' && parsed !== null) {
          const tokenValue = (parsed as { token?: unknown }).token;
          if (typeof tokenValue === 'string') savedToken = tokenValue;
        }
      } catch {
        // Legacy plain-token entries are matched as-is.
      }
      if (savedToken === statusToken) return key.slice('warkop-order-'.length);
    }
  } catch {
    return null;
  }
  return null;
}

const STEPS = ['SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'];
const STEP_LABELS: Record<string, string> = {
  SUBMITTED: 'Dikirim',
  ACCEPTED: 'Diterima',
  PREPARING: 'Dibuat',
  READY: 'Siap',
  SERVED: 'Tersaji',
};

export default function OrderStatusPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicOrder | null>(null);
  const [menuToken, setMenuToken] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () =>
      api<PublicOrder>(`/public/orders/${encodeURIComponent(token)}`)
        .then((value) => {
          if (active) {
            setTenantTimezone(value.businessTimezone);
            setMenuToken(findMenuTokenForOrder(token));
            setData(value);
            setError(null);
          }
        })
        .catch((cause) => {
          if (active) setError(cause);
        });
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [token, attempt]);

  if (error && !data) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <ErrorBox error={error} onRetry={() => setAttempt((a) => a + 1)} />
      </main>
    );
  }
  if (!data) return <Loading label="Mencari pesanan…" />;

  const { order } = data;
  const index = STEPS.indexOf(order.status);
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <div className="card p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{order.table} · {dateTime(order.createdAt)}</p>
            <h1 className="mt-1 text-xl font-bold">{order.orderNumber}</h1>
          </div>
          <StatusBadge status={order.status} />
        </div>

        {order.status !== 'CANCELLED' && (
          <div className="mt-7 flex justify-between">
            {STEPS.map((step, i) => (
              <div key={step} className="flex flex-1 flex-col items-center gap-1.5">
                <span
                  className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${
                    i <= index ? 'bg-brand-600 text-white' : 'bg-slate-100 text-muted'
                  }`}
                >
                  {i <= index ? '✓' : i + 1}
                </span>
                <span className="text-center text-[10px] font-medium text-muted">
                  {STEP_LABELS[step] ?? step}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-7 border-t border-line pt-4">
          {order.items.map((item, i) => (
            <div key={i} className="flex justify-between gap-3 py-1.5 text-sm">
              <span>{item.quantity}× {item.name}</span>
              <span className="font-semibold">{rupiah(item.lineTotal)}</span>
            </div>
          ))}
          <div className="mt-3 flex justify-between border-t border-line pt-3 font-bold">
            <span>Total</span>
            <span>{rupiah(order.total)}</span>
          </div>
        </div>
        {order.notes && <p className="mt-3 text-sm text-muted">Catatan: {order.notes}</p>}
      </div>
      <p className="mt-4 text-center text-xs text-muted">
        Status diperbarui otomatis.
        {menuToken && (
          <>
            {' '}
            <Link href={`/t/${menuToken}`} className="text-brand-600">Kembali ke menu</Link>
          </>
        )}
      </p>
    </main>
  );
}
