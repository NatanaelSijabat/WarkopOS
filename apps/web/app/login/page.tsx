'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, friendlyMessage, setSelectedTenantId } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      setSelectedTenantId(null);
      router.replace('/dashboard');
      router.refresh();
    } catch (cause) {
      setError(friendlyMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-600 text-xl font-black text-white">
            W
          </div>
          <h1 className="mt-4 text-2xl font-bold">Masuk WarkopOS</h1>
          <p className="mt-1 text-sm text-muted">Gunakan akun staf yang telah dibuat owner.</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kasir@warkop.demo"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="password">Kata sandi</label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Memeriksa…' : 'Masuk'}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-muted">
          Belum memiliki akun? Hubungi pemilik warkop untuk dibuatkan akun staf.
        </p>
      </div>
    </main>
  );
}
