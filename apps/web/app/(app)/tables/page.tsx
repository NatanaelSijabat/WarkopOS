'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, dateTime, post, rupiah, type Me } from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, StatusBadge, useNotice } from '@/components/ui';

interface StaffTable {
  id: string;
  tableNumber: string;
  displayName: string;
  status: string;
  tokenActive: boolean;
  openSession: { id: string; openedAt: string; balance: number } | null;
}
interface WaiterCall {
  id: string;
  table: string;
  createdAt: string;
}

export default function TablesPage() {
  const [tables, setTables] = useState<StaffTable[]>([]);
  const [calls, setCalls] = useState<WaiterCall[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const notice = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tableData, meData] = await Promise.all([
        api<{ tables: StaffTable[] }>('/staff/tables'),
        api<Me>('/auth/me'),
      ]);
      const callData = ['OWNER', 'MANAGER', 'WAITER'].includes(meData.role)
        ? await api<{ calls: WaiterCall[] }>('/staff/waiter-calls')
        : { calls: [] as WaiterCall[] };
      setTables(tableData.tables);
      setCalls(callData.calls);
      setMe(meData);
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

  async function acknowledge(id: string) {
    try {
      await post(`/staff/waiter-calls/${id}/ack`, {});
      notice.ok('Panggilan ditanggapi');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;
  if (loading && !me) return <Loading label="Memuat meja…" />;

  return (
    <>
      <PageHeader
        title="Meja & Sesi"
        subtitle="Pantau status meja, sesi aktif, dan panggilan waiter."
      />
      {calls.length > 0 && (
        <div className="card mb-6 border-amber-200 bg-amber-50/60 p-4">
          <h2 className="text-sm font-bold text-amber-900">Panggilan waiter ({calls.length})</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {calls.map((call) => (
              <div key={call.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 ring-1 ring-amber-200">
                <div>
                  <p className="text-sm font-semibold">{call.table}</p>
                  <p className="text-[11px] text-muted">{dateTime(call.createdAt)}</p>
                </div>
                <button className="btn-primary !px-3 !py-1.5 !text-xs" onClick={() => void acknowledge(call.id)}>Tanggapi</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tables.length === 0 ? (
        <EmptyState title="Belum ada meja" hint="Owner dapat menambahkan meja di halaman QR Meja." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tables.map((table) => (
            <div key={table.id} className={`card p-4 ${table.status === 'NEEDS_ATTENTION' ? 'border-amber-300 bg-amber-50/40' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">{table.displayName}</p>
                  <p className="text-[11px] text-muted">Meja {table.tableNumber}</p>
                </div>
                <StatusBadge status={table.status} />
              </div>
              {table.openSession ? (
                <div className="mt-4">
                  <p className="text-[11px] text-muted">Sesi dibuka {dateTime(table.openSession.openedAt)}</p>
                  <p className="mt-1 text-sm font-bold text-brand-700">{rupiah(table.openSession.balance)}</p>
                  {me && ['OWNER', 'MANAGER', 'CASHIER'].includes(me.role) && (
                    <Link href={`/bills?session=${table.openSession.id}`} className="mt-2 block text-xs font-semibold text-brand-600">
                      Lihat bill →
                    </Link>
                  )}
                </div>
              ) : (
                <p className="mt-4 text-xs text-muted">Tidak ada sesi aktif.</p>
              )}
              {!table.tokenActive && <p className="mt-2 text-[11px] text-rose-600">QR dinonaktifkan</p>}
            </div>
          ))}
        </div>
      )}
      {me && ['OWNER', 'MANAGER'].includes(me.role) && (
        <p className="mt-5 text-sm text-muted">
          Mengubah QR meja? <Link href="/admin/tables" className="font-semibold text-brand-600">Buka pengaturan QR Meja →</Link>
        </p>
      )}
      <Notice notice={notice.notice} />
    </>
  );
}
