'use client';

import { useEffect, useState } from 'react';
import { api, dateTime, rupiah, today } from '@/lib/api';
import { CursorPagination, EmptyState, ErrorBox, Loading, PageHeader } from '@/components/ui';

interface Sales {
  range: { from: string; to: string };
  collected: number;
  cash: number;
  qris: number;
  transactionCount: number;
  paymentCount: number;
  paidSessionCount: number;
  voidedTotal: number;
  refundedTotal: number;
  outstanding: number;
  topItems: Array<{ name: string; quantity: number; revenue: number }>;
  note: string;
}
interface Reconciliation {
  openSessions: number;
  billedOnOpenSessions: number;
  collectedOnOpenSessions: number;
  outstanding: number;
}
interface ShiftReport {
  shifts: Array<{
    id: string;
    status: string;
    openedAt: string;
    closedAt: string | null;
    businessDate: string | null;
    cashierUserId: string;
    openedByUserId: string;
    template: { name: string } | null;
    roster: Array<{ userId: string; roleSnapshot: string }>;
    openingCash: number;
    expectedCash: number | null;
    closingCash: number | null;
    variance: number | null;
    summary: string | null;
  }>;
  nextCursor: string | null;
}

export default function ReportsPage() {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [sales, setSales] = useState<Sales | null>(null);
  const [recon, setRecon] = useState<Reconciliation | null>(null);
  const [shifts, setShifts] = useState<ShiftReport['shifts']>([]);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const query = `?from=${from}&to=${to}`;
      const cursor = cursorHistory[cursorHistory.length - 1];
      const shiftQuery = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const [salesData, reconData, shiftData] = await Promise.all([
        api<Sales>(`/owner/reports/sales${query}`),
        api<Reconciliation>('/owner/reports/reconciliation'),
        api<ShiftReport>(`/owner/reports/shifts${shiftQuery}`),
      ]);
      setSales(salesData);
      setRecon(reconData);
      setShifts(shiftData.shifts);
      setNextCursor(shiftData.nextCursor);
      setError(null);
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, cursorHistory]);

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;

  return (
    <>
      <PageHeader title="Laporan" subtitle="Angka berdasarkan catatan transaksi, bukan pesanan yang belum dibayar." />
      <div className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <div><label className="label">Dari</label><input className="input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setCursorHistory([]); }} /></div>
        <div><label className="label">Sampai</label><input className="input" type="date" value={to} onChange={(e) => { setTo(e.target.value); setCursorHistory([]); }} /></div>
        <button className="btn-primary !py-2.5" onClick={() => void load()}>Muat laporan</button>
        <p className="ml-auto text-xs text-muted">Batas tanggal mengikuti timezone tenant.</p>
      </div>

      {loading && !sales ? <Loading label="Menghitung laporan…" /> : sales && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card label="Penjualan terkumpul" value={rupiah(sales.collected)} accent />
            <Card label="Tunai" value={rupiah(sales.cash)} />
            <Card label="QRIS" value={rupiah(sales.qris)} />
            <Card label="Sesi lunas" value={String(sales.paidSessionCount)} />
            <Card label="Pesanan dibatalkan" value={rupiah(sales.voidedTotal)} />
            <Card label="Refund" value={rupiah(sales.refundedTotal)} />
            <Card label="Belum dibayar (meja aktif)" value={rupiah(sales.outstanding)} />
            <Card label="Jumlah pembayaran" value={String(sales.paymentCount)} />
          </div>
          <p className="mt-3 text-xs text-muted">{sales.note}</p>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="mb-4 font-bold">Item terlaris</h2>
              {sales.topItems.length === 0 ? <EmptyState title="Belum ada penjualan" /> : (
                <div className="divide-y divide-line">
                  {sales.topItems.map((item) => (
                    <div key={item.name} className="flex justify-between py-2 text-sm">
                      <span>{item.name} <span className="text-muted">×{item.quantity}</span></span>
                      <span className="font-semibold">{rupiah(item.revenue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="card p-5">
              <h2 className="mb-4 font-bold">Rekonsiliasi meja aktif</h2>
              {recon && (
                <div className="space-y-2 text-sm">
                  <Row label="Sesi terbuka" value={String(recon.openSessions)} />
                  <Row label="Total tagihan" value={rupiah(recon.billedOnOpenSessions)} />
                  <Row label="Sudah terkumpul" value={rupiah(recon.collectedOnOpenSessions)} />
                  <Row label="Outstanding" value={rupiah(recon.outstanding)} accent />
                </div>
              )}
            </section>
          </div>

          <section className="card mt-6 overflow-hidden">
            <h2 className="p-5 font-bold">Riwayat shift</h2>
            {shifts.length === 0 ? <EmptyState title="Belum ada shift" /> : (
              <>
              <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-muted">
                  <tr><th className="p-3">Tanggal</th><th className="p-3">Shift</th><th className="p-3">Staf</th><th className="p-3">Kas awal</th><th className="p-3">Expected</th><th className="p-3">Aktual</th><th className="p-3">Selisih</th></tr>
                </thead>
                <tbody>
                  {shifts.map((shift) => (
                    <tr key={shift.id} className="table-row">
                      <td className="p-3">{shift.businessDate ?? dateTime(shift.openedAt)}</td>
                      <td className="p-3">{shift.template?.name ?? 'Manual'}</td>
                      <td className="p-3 text-xs">{shift.roster.length} staf · {shift.roster.map((entry) => entry.roleSnapshot).join(', ')}</td>
                      <td className="p-3">{rupiah(shift.openingCash)}</td>
                      <td className="p-3">{rupiah(shift.expectedCash ?? 0)}</td>
                      <td className="p-3">{rupiah(shift.closingCash ?? 0)}</td>
                      <td className={`p-3 font-semibold ${(shift.variance ?? 0) === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {rupiah(shift.variance ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <CursorPagination
                page={cursorHistory.length + 1}
                hasNext={Boolean(nextCursor)}
                onPrev={() => setCursorHistory((current) => current.slice(0, -1))}
                onNext={() => { if (nextCursor) setCursorHistory((current) => [...current, nextCursor]); }}
              />
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}

function Card({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <div className="card p-5"><p className="text-xs text-muted">{label}</p><p className={`mt-2 text-xl font-bold ${accent ? 'text-brand-700' : ''}`}>{value}</p></div>;
}
function Row({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <div className="flex justify-between border-b border-line py-2 last:border-0"><span className="text-muted">{label}</span><span className={accent ? 'font-bold text-brand-700' : 'font-semibold'}>{value}</span></div>;
}
