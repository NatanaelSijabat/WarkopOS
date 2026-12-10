'use client';

import { useEffect, useState } from 'react';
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
