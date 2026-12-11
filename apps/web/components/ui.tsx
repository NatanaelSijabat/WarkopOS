'use client';

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { friendlyMessage, rupiah } from '@/lib/api';

const statusStyles: Record<string, string> = {
  SUBMITTED: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  ACCEPTED: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  PREPARING: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  READY: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  SERVED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  PAID: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  PENDING_VERIFICATION: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  OPEN: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
  AVAILABLE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  OCCUPIED: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  NEEDS_ATTENTION: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  INACTIVE: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

const statusLabels: Record<string, string> = {
  SUBMITTED: 'Dikirim',
  ACCEPTED: 'Diterima',
  PREPARING: 'Dibuat',
  READY: 'Siap',
  SERVED: 'Tersaji',
  CANCELLED: 'Dibatalkan',
  PAID: 'Lunas',
  PENDING_VERIFICATION: 'Menunggu verifikasi',
  REJECTED: 'Ditolak',
  OPEN: 'Buka',
  CLOSED: 'Tutup',
  AVAILABLE: 'Tersedia',
  OCCUPIED: 'Terisi',
  NEEDS_ATTENTION: 'Perlu bantuan',
  ACTIVE: 'Aktif',
  INACTIVE: 'Nonaktif',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      data-status={status}
      className={`badge ${statusStyles[status] ?? 'bg-slate-100 text-slate-600'}`}
    >
      {statusLabels[status] ?? status.replaceAll('_', ' ')}
    </span>
  );
}

export function Loading({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div className="flex min-h-40 items-center justify-center gap-3 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      {label}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <div className="mb-2 text-2xl">☕</div>
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = friendlyMessage(error);
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <p className="font-semibold">Terjadi masalah</p>
      <p className="mt-1">{message}</p>
      {onRetry && (
        <button className="btn-secondary mt-3 !py-1.5 !text-xs" onClick={onRetry}>
          Coba lagi
        </button>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Money({ value, className = '' }: { value: number; className?: string }) {
  return <span className={className}>{rupiah(value)}</span>;
}

export function useNotice() {
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(id);
  }, [notice]);
  return {
    notice,
    ok: (text: string) => setNotice({ kind: 'ok', text }),
    fail: (error: unknown) =>
      setNotice({ kind: 'error', text: friendlyMessage(error) }),
  };
}

export function Notice({ notice }: { notice: ReturnType<typeof useNotice>['notice'] }) {
  if (!notice) return null;
  return (
    <div
      className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${
        notice.kind === 'ok' ? 'bg-emerald-600' : 'bg-rose-600'
      }`}
      role="status"
    >
      {notice.text}
    </div>
  );
}

/** Client-side paging for lists already loaded into the browser. */
export function usePaged<T>(items: readonly T[], pageSize = 20) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const start = (page - 1) * pageSize;
  return {
    page,
    setPage,
    totalPages,
    total: items.length,
    start,
    pageItems: items.slice(start, start + pageSize),
  };
}

export function Pagination({
  page,
  setPage,
  totalPages,
  total,
  start,
  pageSize,
}: {
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  totalPages: number;
  total: number;
  start: number;
  pageSize: number;
}) {
  if (total === 0) return null;
  const from = start + 1;
  const to = Math.min(start + pageSize, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted">
      <span>Menampilkan {from}–{to} dari {total}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-secondary !px-2 !py-1 !text-[11px]"
          disabled={page <= 1}
          onClick={() => setPage((current) => current - 1)}
        >
          Sebelumnya
        </button>
        <span className="px-2">{page} / {totalPages}</span>
        <button
          type="button"
          className="btn-secondary !px-2 !py-1 !text-[11px]"
          disabled={page >= totalPages}
          onClick={() => setPage((current) => current + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}

/** Server-side cursor paging for large, append-only datasets. */
export function CursorPagination({
  page,
  totalPages,
  hasNext,
  onPrev,
  onNext,
}: {
  page: number;
  totalPages?: number;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3 text-xs text-muted">
      <span>Halaman {page}{totalPages ? ` / ${totalPages}` : ''}</span>
      <div className="flex items-center gap-1">
        <button type="button" className="btn-secondary !px-2 !py-1 !text-[11px]" disabled={page <= 1} onClick={onPrev}>
          Sebelumnya
        </button>
        <button type="button" className="btn-secondary !px-2 !py-1 !text-[11px]" disabled={!hasNext} onClick={onNext}>
          Berikutnya
        </button>
      </div>
    </div>
  );
}
