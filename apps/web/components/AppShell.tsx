'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, api, getSelectedTenantId, setSelectedTenantId, setTenantTimezone, type Me } from '@/lib/api';
import { Loading } from '@/components/ui';

interface NavItem {
  href: string;
  label: string;
  icon: string;
  roles?: string[];
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Ringkasan', icon: '◫' },
  { href: '/orders', label: 'Pesanan', icon: '≡', roles: ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN'] },
  { href: '/tables', label: 'Meja & Sesi', icon: '▦', roles: ['OWNER', 'MANAGER', 'WAITER'] },
  { href: '/bills', label: 'Kasir & Bill', icon: 'RP', roles: ['OWNER', 'MANAGER', 'CASHIER'] },
  { href: '/menu', label: 'Menu', icon: '☰', roles: ['OWNER', 'MANAGER'] },
  { href: '/admin/tables', label: 'QR Meja', icon: '▣', roles: ['OWNER', 'MANAGER'] },
  { href: '/reports', label: 'Laporan', icon: '↗', roles: ['OWNER', 'MANAGER'] },
  { href: '/staff', label: 'Staf', icon: '♙', roles: ['OWNER'] },
  { href: '/shifts', label: 'Jadwal Shift', icon: '◷', roles: ['OWNER'] },
  { href: '/settings', label: 'Pengaturan', icon: '⚙', roles: ['OWNER', 'MANAGER'] },
  { href: '/audit', label: 'Riwayat', icon: '◷', roles: ['OWNER', 'MANAGER'] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    async function loadMe(allowTenantFallback: boolean): Promise<void> {
      try {
        const value = await api<Me>('/auth/me');
        if (cancelled) return;
        setTenantTimezone(value.tenant.timezone);
        setMe(value);
      } catch (cause) {
        if (cancelled) return;
        if (allowTenantFallback && getSelectedTenantId()) {
          setSelectedTenantId(null);
          void loadMe(false);
          return;
        }
        if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
          router.replace('/login');
        } else {
          setError(cause instanceof Error ? cause.message : 'Terjadi masalah. Coba lagi.');
        }
      }
    }
    void loadMe(true);
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setSelectedTenantId(null);
      router.replace('/login');
      router.refresh();
    }
  }

  if (error) return <div className="p-8 text-rose-700">{error}</div>;
  if (!me) return <Loading label="Menyiapkan workspace…" />;

  const links = NAV.filter((item) => !item.roles || item.roles.includes(me.role));
  const roleLabel: Record<string, string> = {
    OWNER: 'Owner',
    MANAGER: 'Manajer',
    WAITER: 'Waiter',
    KITCHEN: 'Dapur',
    CASHIER: 'Kasir',
  };

  return (
    <div className="min-h-screen lg:flex">
      <aside className="shrink-0 border-b border-line bg-surface lg:w-64 lg:border-b-0 lg:border-r lg:min-h-screen">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-lg font-black text-white">
            W
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">WarkopOS</p>
            <p className="truncate text-xs text-muted">{me.tenant.name}</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-6">
          {links.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active ? 'bg-brand-50 text-brand-700' : 'text-muted hover:bg-slate-50 hover:text-ink'
                }`}
              >
                <span className="w-5 text-center text-xs font-bold">{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between gap-4 border-b border-line bg-surface px-5 py-3.5">
          <div className="min-w-0">
            <p className="truncate text-xs text-muted">{me.tenant.name} · {me.tenant.timezone}</p>
            <p className="truncate text-sm font-semibold">{me.user.name}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {me.memberships.length > 1 && (
              <>
                <label className="sr-only" htmlFor="tenant-switcher">Tenant</label>
                <select
                  id="tenant-switcher"
                  className="input !w-auto !py-1.5 !text-xs"
                  value={me.tenantId}
                  onChange={(event) => {
                    setSelectedTenantId(event.target.value);
                    window.location.reload();
                  }}
                >
                  {me.memberships.map((membership) => (
                    <option key={membership.tenantId} value={membership.tenantId}>
                      {membership.tenantName}
                    </option>
                  ))}
                </select>
              </>
            )}
            <span className="badge bg-brand-50 text-brand-700 ring-1 ring-brand-200">
              {roleLabel[me.role] ?? me.role}
            </span>
            <button className="btn-ghost !py-1.5 !text-xs" onClick={logout}>
              Keluar
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
