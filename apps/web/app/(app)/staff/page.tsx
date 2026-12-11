'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, patch, post } from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, Pagination, StatusBadge, useNotice, usePaged } from '@/components/ui';

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}
const ROLES = ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN', 'CASHIER'] as const;

export default function StaffPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('WAITER');
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const notice = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ members: Member[] }>('/owner/members');
      setMembers(data.members);
      setError(null);
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await post('/owner/members', { name, displayName: name, email, password, role });
      setName(''); setEmail(''); setPassword('');
      notice.ok('Anggota ditambahkan');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function update(id: string, body: Record<string, string>) {
    try {
      await patch(`/owner/members/${id}`, body);
      notice.ok('Data anggota diperbarui');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  const paged = usePaged(members, 15);

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;
  if (loading) return <Loading label="Memuat staf…" />;

  return (
    <>
      <PageHeader title="Staf & Akses" subtitle="Keanggotaan tenant dan peran pengguna." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="card overflow-hidden">
          {members.length === 0 ? <EmptyState title="Belum ada staf" /> : (
            <>
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-muted">
                <tr><th className="p-3">Nama</th><th className="p-3">Peran</th><th className="p-3">Status</th><th className="p-3">Aksi</th></tr>
              </thead>
              <tbody>
                {paged.pageItems.map((member) => (
                  <tr key={member.id} className="table-row">
                    <td className="p-3"><p className="font-semibold">{member.name}</p><p className="text-xs text-muted">{member.email}</p></td>
                    <td className="p-3">
                      <select
                        className="input !w-32 !py-1.5 !text-xs"
                        value={member.role}
                        onChange={(e) => void update(member.id, { role: e.target.value })}
                      >
                        {ROLES.map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </td>
                    <td className="p-3"><StatusBadge status={member.status} /></td>
                    <td className="p-3">
                      <button
                        className="btn-secondary !px-2 !py-1 !text-[11px]"
                        onClick={() => void update(member.id, { status: member.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })}
                      >
                        {member.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination
              page={paged.page}
              setPage={paged.setPage}
              totalPages={paged.totalPages}
              total={paged.total}
              start={paged.start}
              pageSize={15}
            />
            </>
          )}
        </section>
        <form className="card h-fit space-y-3 p-5" onSubmit={add}>
          <h2 className="font-bold">Tambah staf</h2>
          <div><label className="label">Nama staf (unik per tenant)</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
          <div><label className="label">Email</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <div><label className="label">Kata sandi (min. 8)</label><input className="input" type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          <div><label className="label">Peran</label><select className="input" value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((value) => <option key={value}>{value}</option>)}</select></div>
          <button className="btn-primary w-full !py-2 !text-xs">Tambah</button>
          <p className="text-[11px] text-muted">Jika email sudah terdaftar, kata sandi diabaikan dan keanggotaan ditambahkan.</p>
        </form>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}
