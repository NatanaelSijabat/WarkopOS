'use client';

import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { api, dateTime, post, type AdminTable } from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, Pagination, StatusBadge, useNotice, usePaged } from '@/components/ui';

export default function AdminTablesPage() {
  const [tables, setTables] = useState<AdminTable[]>([]);
  const [number, setNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [newToken, setNewToken] = useState<{ table: string; number: string; token: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const notice = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ tables: AdminTable[] }>('/owner/tables');
      setTables(data.tables);
      setError(null);
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!newToken) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    const url = `${window.location.origin}/t/${newToken.token}`;
    QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: 'M' })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [newToken]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      const data = await post<{ table: AdminTable; publicToken: string }>('/owner/tables', {
        tableNumber: number,
        displayName,
      });
      setNewToken({ table: data.table.displayName, number: data.table.tableNumber, token: data.publicToken });
      setNumber('');
      setDisplayName('');
      notice.ok('Meja dibuat. Simpan tautan QR sekarang.');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function rotate(id: string) {
    try {
      const data = await post<{ publicToken: string }>(`/owner/tables/${id}/rotate-token`, {});
      const table = tables.find((item) => item.id === id);
      setNewToken({ table: table?.displayName ?? 'Meja', number: table?.tableNumber ?? '', token: data.publicToken });
      notice.ok('Token QR diperbarui');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function revoke(id: string) {
    try {
      await post(`/owner/tables/${id}/revoke-token`, {});
      notice.ok('Token QR dinonaktifkan');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  const paged = usePaged(tables, 15);

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;
  if (loading) return <Loading label="Memuat meja…" />;

  return (
    <>
      <PageHeader title="QR Meja" subtitle="Kelola meja dan token QR publik. Token hanya ditampilkan sekali." />
      {newToken && (
        <>
          <div className="card mb-5 border-emerald-200 bg-emerald-50/60 p-5">
            <div className="flex flex-wrap gap-4">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR Meja ${newToken.table}`}
                  className="h-36 w-36 shrink-0 rounded-lg bg-white p-2 ring-1 ring-emerald-200"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">QR untuk {newToken.table}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg bg-white p-2 text-xs ring-1 ring-emerald-200">
                    {typeof window !== 'undefined' ? `${window.location.origin}/t/${newToken.token}` : newToken.token}
                  </code>
                  <button
                    className="btn-secondary !py-1.5 !text-xs"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(`${window.location.origin}/t/${newToken.token}`);
                        notice.ok('Tautan disalin');
                      } catch {
                        notice.fail(new Error('Gagal menyalin tautan. Salin manual dari kotak di atas.'));
                      }
                    }}
                  >
                    Salin
                  </button>
                  <button className="btn-primary !py-1.5 !text-xs" disabled={!qrDataUrl} onClick={() => window.print()}>
                    Cetak QR
                  </button>
                </div>
                <p className="mt-2 text-xs text-emerald-800">
                  Cetak QR ini lalu tempel di meja. Token hanya dapat dilihat sekarang; setelah ditutup, gunakan Putar token untuk membuat QR baru.
                </p>
              </div>
            </div>
          </div>
          {qrDataUrl && (
            <div className="qr-print-card hidden print:block">
              <p className="qr-print-kicker">Pindai untuk melihat menu &amp; pesan</p>
              <p className="qr-print-table">{newToken.table}</p>
              {newToken.number && <p className="qr-print-number">Meja No. {newToken.number}</p>}
              <img src={qrDataUrl} alt="" className="qr-print-img" />
              <p className="qr-print-note">Arahkan kamera HP ke QR ini, lalu tunjukkan nomor pesanan di layar kepada waiter/kasir.</p>
            </div>
          )}
        </>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="card overflow-hidden">
          {tables.length === 0 ? (
            <EmptyState title="Belum ada meja" hint="Tambahkan meja melalui form di samping." />
          ) : (
            <>
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-muted">
                <tr><th className="p-3">Meja</th><th className="p-3">Status</th><th className="p-3">QR</th><th className="p-3">Aksi</th></tr>
              </thead>
              <tbody>
                {paged.pageItems.map((table) => (
                  <tr key={table.id} className="table-row">
                    <td className="p-3">
                      <p className="font-semibold">{table.displayName}</p>
                      <p className="text-xs text-muted">No. {table.tableNumber} · {dateTime(table.createdAt)}</p>
                    </td>
                    <td className="p-3"><StatusBadge status={table.status} /></td>
                    <td className="p-3">{table.tokenActive ? <span className="text-emerald-700">Aktif</span> : <span className="text-rose-600">Dicabut</span>}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <button className="btn-secondary !px-2 !py-1 !text-[11px]" onClick={() => void rotate(table.id)}>Putar token</button>
                        <button className="btn-ghost !px-2 !py-1 !text-[11px] text-rose-600" onClick={() => void revoke(table.id)}>Cabut</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination page={paged.page} setPage={paged.setPage} totalPages={paged.totalPages} total={paged.total} start={paged.start} pageSize={15} />
            </>
          )}
        </div>
        <form className="card h-fit space-y-3 p-5" onSubmit={create}>
          <h2 className="font-bold">Tambah meja</h2>
          <div>
            <label className="label">Nomor meja</label>
            <input className="input" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="06" required />
          </div>
          <div>
            <label className="label">Nama tampilan</label>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Meja 06" required />
          </div>
          <button className="btn-primary w-full !py-2 !text-xs">Buat & tampilkan QR</button>
        </form>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}
