'use client';

import { useEffect, useState } from 'react';
import { api, dateTime } from '@/lib/api';
import { CursorPagination, EmptyState, ErrorBox, Loading, PageHeader } from '@/components/ui';

interface Log {
  id: string;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId: string | null;
  afterSnapshot: string | null;
  reason: string | null;
  createdAt: string;
}

export default function AuditPage() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cursor = cursorHistory[cursorHistory.length - 1];
    const url = `/owner/audit?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    api<{ logs: Log[]; nextCursor: string | null }>(url)
      .then((data) => {
        setLogs(data.logs);
        setNextCursor(data.nextCursor);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [cursorHistory]);

  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading label="Memuat riwayat…" />;

  return (
    <>
      <PageHeader title="Riwayat aktivitas" subtitle="Catatan audit untuk perubahan pesanan, pembayaran, staf, dan pengaturan." />
      {logs.length === 0 ? <EmptyState title="Belum ada aktivitas" /> : (
        <div className="card divide-y divide-line">
          {logs.map((log) => (
            <details key={log.id} className="p-4">
              <summary className="cursor-pointer list-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge bg-brand-50 text-brand-700">{log.action.replaceAll('_', ' ')}</span>
                    <span className="text-sm font-semibold">{log.actorLabel}</span>
                    <span className="text-xs text-muted">{log.entityType}</span>
                  </div>
                  <span className="text-xs text-muted">{dateTime(log.createdAt)}</span>
                </div>
              </summary>
              {(log.reason || log.afterSnapshot) && (
                <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs">
                  {log.reason && <p className="mb-1"><b>Alasan:</b> {log.reason}</p>}
                  <pre className="overflow-auto whitespace-pre-wrap break-all text-muted">{log.afterSnapshot ?? '—'}</pre>
                </div>
              )}
            </details>
          ))}
          <CursorPagination
            page={cursorHistory.length + 1}
            hasNext={Boolean(nextCursor)}
            onPrev={() => setCursorHistory((current) => current.slice(0, -1))}
            onNext={() => { if (nextCursor) setCursorHistory((current) => [...current, nextCursor]); }}
          />
        </div>
      )}
    </>
  );
}
