'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  dateTime,
  newIdempotencyKey,
  post,
  rupiah,
  type Bill,
  type Me,
  type Shift,
  type ShiftTemplate,
} from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, Pagination, StatusBadge, useNotice, usePaged } from '@/components/ui';

interface BillSummary {
  sessionId: string;
  table: string;
  total: number;
  paid: number;
  balance: number;
  openedAt: string;
}
interface QrisInfo {
  merchantName: string;
  staticPayload: string;
  instructions: string;
}
interface CashierMember {
  userId: string;
  name: string;
  role: string;
  status: string;
}

export default function BillsPage() {
  const [bills, setBills] = useState<BillSummary[]>([]);
  const [bill, setBill] = useState<Bill | null>(null);
  const [shift, setShift] = useState<Shift | null>(null);
  const [qris, setQris] = useState<QrisInfo | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [members, setMembers] = useState<CashierMember[]>([]);
  const [cashierUserId, setCashierUserId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [tendered, setTendered] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [closingCash, setClosingCash] = useState('0');
  const [closeNotes, setCloseNotes] = useState('');
  const [closeResult, setCloseResult] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [loaded, setLoaded] = useState(false);
  const notice = useNotice();
  const paymentIntentRef = useRef<{ key: string; fingerprint: string } | null>(null);

  const load = useCallback(async (preserveSessionId?: string) => {
    try {
      const meData = await api<Me>('/auth/me');
      setMe(meData);
      const [billData, shiftData, qrisData] = await Promise.all([
        api<{ bills: BillSummary[] }>('/cashier/bills'),
        api<{ shift: Shift | null }>('/cashier/shifts/current'),
        api<QrisInfo>('/cashier/qris'),
      ]);
      setBills(billData.bills);
      setShift(shiftData.shift);
      setQris(qrisData);
      if (meData.role === 'OWNER') {
        const [templateData, memberData] = await Promise.all([
          api<{ templates: ShiftTemplate[] }>('/owner/shift-templates'),
          api<{ members: CashierMember[] }>('/owner/members'),
        ]);
        setTemplates(templateData.templates.filter((item) => item.isActive));
        setMembers(memberData.members.filter((item) => item.status === 'ACTIVE'));
        setCashierUserId((current) => current || memberData.members.find((item) => item.role === 'CASHIER' && item.status === 'ACTIVE')?.userId || '');
        setTemplateId((current) => current || templateData.templates.find((item) => item.isActive)?.id || '');
      }
      setError(null);
      const requested = new URLSearchParams(window.location.search).get('session');
      const target =
        preserveSessionId ??
        requested ??
        billData.bills.find((item) => item.balance > 0)?.sessionId ??
        billData.bills[0]?.sessionId;
      if (target) {
        const detail = await api<{ bill: Bill }>(`/cashier/bills/${target}`);
        setBill(detail.bill);
        setTendered(String(detail.bill.balance));
      } else {
        setBill(null);
      }
      setLoaded(true);
    } catch (cause) {
      setError(cause);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function selectBill(sessionId: string) {
    try {
      const data = await api<{ bill: Bill }>(`/cashier/bills/${sessionId}`);
      setBill(data.bill);
      setTendered(String(data.bill.balance));
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function record(method: 'CASH' | 'QRIS_STATIC') {
    if (!bill) return;
    setBusy(true);
    try {
      const amountTendered = method === 'CASH' ? Number(tendered) : null;
      const fingerprint = JSON.stringify({ sessionId: bill.sessionId, method, amountTendered });
      if (!paymentIntentRef.current || paymentIntentRef.current.fingerprint !== fingerprint) {
        paymentIntentRef.current = { key: newIdempotencyKey('pay'), fingerprint };
      }
      const body: Record<string, unknown> = {
        sessionId: bill.sessionId,
        method,
        idempotencyKey: paymentIntentRef.current.key,
      };
      if (method === 'CASH') body.amountTendered = amountTendered;
      const response = await post<{ bill: Bill }>('/cashier/payments', body);
      paymentIntentRef.current = null;
      setBill(response.bill);
      notice.ok(method === 'CASH' ? 'Pembayaran tunai tercatat' : 'QRIS menunggu verifikasi kasir');
      await load(bill.sessionId);
    } catch (cause) {
      notice.fail(cause);
    } finally {
      setBusy(false);
    }
  }

  async function verify(paymentId: string) {
    try {
      await post(`/cashier/payments/${paymentId}/verify`, {});
      notice.ok('Pembayaran QRIS diverifikasi');
      await load(bill?.sessionId);
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function reject(paymentId: string) {
    const reason = window.prompt('Alasan penolakan:', 'Pembayaran tidak ditemukan');
    if (!reason) return;
    try {
      await post(`/cashier/payments/${paymentId}/reject`, { reason });
      notice.ok('Pembayaran ditolak');
      await load(bill?.sessionId);
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function closeBill() {
    if (!bill) return;
    try {
      await post(`/cashier/sessions/${bill.sessionId}/close`, {});
      notice.ok('Sesi ditutup');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function openShift() {
    if (!cashierUserId) {
      notice.fail(new Error('Pilih kasir penanggung jawab laci terlebih dahulu.'));
      return;
    }
    try {
      const result = await post<{ warning: string | null }>('/cashier/shifts/open', {
        openingCash: Number(openingCash),
        cashierUserId,
        ...(templateId ? { templateId } : {}),
      });
      notice.ok(result.warning ? `Shift dibuka. ${result.warning}` : 'Shift dibuka');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function closeShift() {
    if (!shift) return;
    setBusy(true);
    try {
      const result = await post<Record<string, unknown>>(`/cashier/shifts/${shift.id}/close`, {
        closingCash: Number(closingCash),
        notes: closeNotes || undefined,
      });
      setCloseResult(result);
      notice.ok('Shift ditutup');
      await load();
    } catch (cause) {
      notice.fail(cause);
    } finally {
      setBusy(false);
    }
  }

  const pagedBills = usePaged(bills, 12);

  if (!loaded) return <Loading label="Memuat kasir…" />;
  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;

  return (
    <>
      <PageHeader title="Kasir & Bill" subtitle="Bill per meja, pembayaran tunai/QRIS, dan rekonsiliasi shift." />

      <section className="card mb-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold">Shift kasir</h2>
            <p className="text-xs text-muted">
              {shift
                ? `${shift.businessDate ?? ''} · PIC: ${members.find((item) => item.userId === shift.cashierUserId)?.name ?? shift.cashierUserId.slice(0, 8)} · ${shift.template?.name ?? 'Manual'} · ${shift.roster.length} staf`
                : 'Belum ada shift aktif'}
            </p>
            {!shift && (
              <p className="mt-1 text-xs text-amber-700">Pembayaran baru tidak dapat dicatat sampai owner membuka shift.</p>
            )}
          </div>
          {shift ? <StatusBadge status="OPEN" /> : <span className="badge bg-slate-100 text-muted">Tidak aktif</span>}
        </div>
        {me?.role === 'OWNER' ? (
          shift ? (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label className="label">Uang di laci</label>
                <input className="input" type="number" min="0" value={closingCash} onChange={(e) => setClosingCash(e.target.value)} />
              </div>
              <div className="min-w-56 flex-1">
                <label className="label">Catatan</label>
                <input className="input" value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} />
              </div>
              <button className="btn-secondary" disabled={busy} onClick={() => void closeShift()}>Tutup shift</button>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="w-44">
                <label className="label">Kas awal (Rp)</label>
                <input className="input" type="number" min="0" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} />
              </div>
              <div className="w-52">
                <label className="label">Kasir PIC</label>
                <select className="input" value={cashierUserId} onChange={(e) => setCashierUserId(e.target.value)}>
                  <option value="">Pilih kasir</option>
                  {members.filter((item) => item.role === 'CASHIER').map((item) => (
                    <option key={item.userId} value={item.userId}>{item.name}</option>
                  ))}
                </select>
              </div>
              <div className="w-52">
                <label className="label">Jadwal shift</label>
                <select className="input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                  <option value="">Tanpa jadwal</option>
                  {templates.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>
              <button className="btn-primary" onClick={() => void openShift()}>Buka shift</button>
            </div>
          )
        ) : (
          <p className="mt-3 text-xs text-muted">Hanya owner yang dapat membuka dan menutup shift.</p>
        )}
        {closeResult !== null && (
          <pre className="mt-4 overflow-auto rounded-xl bg-slate-50 p-3 text-xs text-muted">
            {JSON.stringify(closeResult, null, 2)}
          </pre>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <div className="card divide-y divide-line">
          <div className="p-4 text-sm font-bold">Bill terbuka</div>
          {bills.length === 0 ? (
            <EmptyState title="Belum ada bill" hint="Bill muncul saat pelanggan/waiter membuat pesanan." />
          ) : (
            pagedBills.pageItems.map((item) => (
              <button
                key={item.sessionId}
                onClick={() => void selectBill(item.sessionId)}
                className={`block w-full px-4 py-3 text-left ${bill?.sessionId === item.sessionId ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
              >
                <div className="flex justify-between text-sm font-semibold">
                  <span>{item.table}</span>
                  <span className={item.balance > 0 ? 'text-brand-700' : 'text-emerald-700'}>
                    {rupiah(item.balance)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted">{dateTime(item.openedAt)}</p>
              </button>
            ))
          )}
          {bills.length > 0 && (
            <Pagination
              page={pagedBills.page}
              setPage={pagedBills.setPage}
              totalPages={pagedBills.totalPages}
              total={pagedBills.total}
              start={pagedBills.start}
              pageSize={12}
            />
          )}
        </div>

        <div className="card p-5">
          {!bill ? (
            <EmptyState title="Pilih bill" hint="Pilih meja di sebelah kiri untuk melihat rincian." />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{bill.table.displayName}</h2>
                  <p className="text-xs text-muted">Sesi dibuka {dateTime(bill.openedAt)}</p>
                </div>
                <StatusBadge status={bill.sessionStatus} />
              </div>

              <div className="mt-5 divide-y divide-line border-y border-line">
                {bill.orders.map((order) => (
                  <div key={order.id} className="py-3">
                    <div className="flex justify-between">
                      <span className="text-sm font-semibold">{order.orderNumber}</span>
                      <StatusBadge status={order.status} />
                    </div>
                    {order.items.map((item) => (
                      <div key={item.id} className="mt-1 flex justify-between gap-2 text-xs text-muted">
                        <span>{item.quantity}× {item.name}</span>
                        <span>{rupiah(item.lineTotal)}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {bill.orders.length === 0 && <p className="py-3 text-sm text-muted">Tidak ada item pada bill ini.</p>}
              </div>

              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
                <Total label="Total tagihan" value={bill.total} />
                <Total label="Sudah dibayar" value={bill.paid} />
                <Total label="Sisa" value={bill.balance} accent />
              </div>

              {bill.payments.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-bold">Riwayat pembayaran</h3>
                  <div className="space-y-2">
                    {bill.payments.map((payment) => (
                      <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
                        <div>
                          <p className="font-semibold">{payment.method === 'CASH' ? 'Tunai' : 'QRIS statis'} · {rupiah(payment.amount)}</p>
                          <p className="text-xs text-muted">
                            {dateTime(payment.createdAt)}
                            {payment.changeDue !== null && ` · kembalian ${rupiah(payment.changeDue)}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={payment.status} />
                          {payment.status === 'PENDING_VERIFICATION' && (
                            <>
                              <button className="btn-primary !px-3 !py-1.5 !text-xs" onClick={() => void verify(payment.id)}>Verifikasi</button>
                              <button className="btn-secondary !px-3 !py-1.5 !text-xs" onClick={() => void reject(payment.id)}>Tolak</button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {bill.balance > 0 && (
                <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                  <div className="rounded-xl border border-line p-4">
                    <h3 className="text-sm font-bold">Bayar tunai</h3>
                    <label className="label mt-3">Uang diterima</label>
                    <input className="input" type="number" min={bill.balance} value={tendered} onChange={(e) => setTendered(e.target.value)} />
                    <p className="mt-2 text-xs text-muted">Kembalian: {rupiah(Math.max(0, Number(tendered) - bill.balance))}</p>
                    <button className="btn-primary mt-3 w-full !py-2 !text-xs" disabled={busy || !shift} onClick={() => void record('CASH')}>
                      Catat pembayaran
                    </button>
                  </div>
                  <div className="rounded-xl border border-line bg-amber-50/50 p-4">
                    <h3 className="text-sm font-bold">QRIS statis</h3>
                    <p className="mt-2 text-xs text-muted">{qris?.instructions}</p>
                    {qris?.staticPayload && (
                      <p className="mt-2 break-all rounded-lg bg-white p-2 font-mono text-[10px] text-muted ring-1 ring-line">
                        {qris.staticPayload}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] font-semibold text-amber-800">
                      Bill tetap unpaid sampai kasir memverifikasi via aplikasi merchant.
                    </p>
                    <button className="btn-secondary mt-3 w-full !py-2 !text-xs" disabled={busy || !shift} onClick={() => void record('QRIS_STATIC')}>
                      Buat tagihan QRIS
                    </button>
                  </div>
                </div>
              )}

              {bill.balance === 0 && bill.sessionStatus === 'OPEN' && (
                <button className="btn-secondary mt-5 w-full" onClick={() => void closeBill()}>
                  Tutup sesi & meja
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}

function Total({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`font-bold ${accent ? 'text-brand-700' : ''}`}>{rupiah(value)}</p>
    </div>
  );
}
