'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, patch, post, type ShiftTemplate } from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, Pagination, useNotice, usePaged } from '@/components/ui';

interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

const DAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
// Owner bukan "staf bertugas" — owner yang mengatur shift, bukan yang ditugaskan.
const ASSIGNABLE_ROLES = ['MANAGER', 'WAITER', 'KITCHEN', 'CASHIER'];
const ROLE_LABELS: Record<string, string> = {
  MANAGER: 'Manajer',
  WAITER: 'Waiter',
  KITCHEN: 'Dapur / Barista',
  CASHIER: 'Kasir',
};

function toTime(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function toMinute(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export default function ShiftsPage() {
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [start, setStart] = useState('07:00');
  const [end, setEnd] = useState('15:00');
  const [daysMask, setDaysMask] = useState(127);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const notice = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [templateData, memberData] = await Promise.all([
        api<{ templates: ShiftTemplate[] }>('/owner/shift-templates'),
        api<{ members: Member[] }>('/owner/members'),
      ]);
      setTemplates(templateData.templates);
      setMembers(
        memberData.members.filter(
          (member) => member.status === 'ACTIVE' && ASSIGNABLE_ROLES.includes(member.role),
        ),
      );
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

  function edit(template: ShiftTemplate) {
    setEditingId(template.id);
    setName(template.name);
    setStart(toTime(template.startMinute));
    setEnd(toTime(template.endMinute));
    setDaysMask(template.daysMask);
    const assignableIds = new Set(members.map((member) => member.userId));
    setSelected(template.assignments.map((assignment) => assignment.userId).filter((id) => assignableIds.has(id)));
  }

  function reset() {
    setEditingId(null);
    setName('');
    setStart('07:00');
    setEnd('15:00');
    setDaysMask(127);
    setSelected([]);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const body = {
        name,
        startMinute: toMinute(start),
        endMinute: toMinute(end),
        daysMask,
        isActive: true,
        assignments: selected
          .map((userId) => {
            const member = members.find((item) => item.userId === userId);
            return member ? { userId, roleSnapshot: member.role } : null;
          })
          .filter((assignment): assignment is { userId: string; roleSnapshot: string } => assignment !== null),
      };
      if (editingId) await patch(`/owner/shift-templates/${editingId}`, body);
      else await post('/owner/shift-templates', body);
      notice.ok(editingId ? 'Jadwal shift diperbarui' : 'Jadwal shift dibuat');
      reset();
      await load();
    } catch (cause) {
      notice.fail(cause);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(template: ShiftTemplate) {
    try {
      await patch(`/owner/shift-templates/${template.id}`, { isActive: !template.isActive });
      notice.ok(template.isActive ? 'Jadwal dinonaktifkan' : 'Jadwal diaktifkan');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  const paged = usePaged(templates, 10);

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;
  if (loading) return <Loading label="Memuat jadwal shift…" />;

  return (
    <>
      <PageHeader title="Jadwal Shift" subtitle="Owner mengatur jam kerja dan staf yang bertugas. Shift dibuka dari halaman Kasir & Bill." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="card overflow-hidden">
          {templates.length === 0 ? (
            <EmptyState title="Belum ada jadwal" hint="Buat template shift pertama di sebelah kanan." />
          ) : (
            <>
              <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-muted">
                  <tr><th className="p-3">Shift</th><th className="p-3">Jam</th><th className="p-3">Hari</th><th className="p-3">Staf</th><th className="p-3">Aksi</th></tr>
                </thead>
                <tbody>
                  {paged.pageItems.map((template) => {
                    const staffLabel = template.assignments.map((assignment) => {
                      const member = members.find((item) => item.userId === assignment.userId);
                      return `${member?.name ?? assignment.userId} (${assignment.roleSnapshot})`;
                    }).join(', ');
                    return (
                      <tr key={template.id} className="table-row">
                        <td className="p-3">
                          <p className="font-semibold">{template.name}</p>
                          {!template.isActive && <span className="text-xs text-rose-600">Nonaktif</span>}
                        </td>
                        <td className="p-3">{toTime(template.startMinute)} – {toTime(template.endMinute)}</td>
                        <td className="p-3 text-xs">
                          {DAY_LABELS.map((label, index) => (template.daysMask & (1 << index)) !== 0 ? `${label} ` : '')}
                        </td>
                        <td className="max-w-48 truncate p-3 text-xs" title={staffLabel || undefined}>
                          {staffLabel || '—'}
                          {template.assignments.length > 3 && <span className="ml-1 text-muted">+{template.assignments.length - 3}</span>}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            <button className="btn-secondary !px-2 !py-1 !text-[11px]" onClick={() => edit(template)}>Ubah</button>
                            <button className="btn-ghost !px-2 !py-1 !text-[11px]" onClick={() => void toggle(template)}>
                              {template.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
              <Pagination page={paged.page} setPage={paged.setPage} totalPages={paged.totalPages} total={paged.total} start={paged.start} pageSize={10} />
            </>
          )}
        </div>

        <form className="card h-fit space-y-4 p-5" onSubmit={(event) => void save(event)}>
          <h2 className="font-bold">{editingId ? 'Ubah jadwal' : 'Buat jadwal'}</h2>
          <div>
            <label className="label">Nama shift</label>
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Pagi" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Mulai</label>
              <input className="input" type="time" value={start} onChange={(event) => setStart(event.target.value)} required />
            </div>
            <div>
              <label className="label">Selesai</label>
              <input className="input" type="time" value={end} onChange={(event) => setEnd(event.target.value)} required />
            </div>
          </div>
          <div>
            <span className="label">Hari kerja</span>
            <div className="flex flex-wrap gap-1">
              {DAY_LABELS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  className={`badge !px-2 !py-1 !text-[11px] ${(daysMask & (1 << index)) !== 0 ? 'bg-brand-600 text-white' : 'bg-slate-100 text-muted'}`}
                  onClick={() => setDaysMask((mask) => mask ^ (1 << index))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="label">Staf bertugas</span>
              <span className="text-[11px] text-muted">{selected.length} dipilih</span>
            </div>
            <div className="max-h-60 space-y-2 overflow-auto rounded-xl border border-line p-2">
              {members.length === 0 && <p className="text-xs text-muted">Belum ada staf aktif.</p>}
              {ASSIGNABLE_ROLES.map((role) => {
                const group = members.filter((member) => member.role === role);
                if (group.length === 0) return null;
                const chosen = group.filter((member) => selected.includes(member.userId)).length;
                return (
                  <details key={role} className="rounded-lg border border-line">
                    <summary className="cursor-pointer list-none px-2 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50">
                      {ROLE_LABELS[role] ?? role}
                      <span className="ml-1 font-normal text-muted">({group.length}{chosen > 0 ? ` · ${chosen} dipilih` : ''})</span>
                    </summary>
                    <div className="space-y-1 border-t border-line px-2 py-1.5">
                      {group.map((member) => (
                        <label key={member.id} className="flex items-center gap-2 rounded-lg px-1 py-1 text-xs hover:bg-slate-50">
                          <input
                            type="checkbox"
                            checked={selected.includes(member.userId)}
                            onChange={(event) =>
                              setSelected((current) =>
                                event.target.checked
                                  ? [...current, member.userId]
                                  : current.filter((userId) => userId !== member.userId),
                              )
                            }
                          />
                          <span className="truncate">{member.name}</span>
                        </label>
                      ))}
                    </div>
                  </details>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-muted">Grup per peran; buka grup untuk memilih staf. Owner tidak termasuk staf bertugas.</p>
          </div>
          <p className="text-[11px] text-muted">Jam selesai lebih kecil dari jam mulai berarti shift lewat tengah malam.</p>
          <button className="btn-primary w-full !py-2 !text-xs" disabled={saving}>
            {saving ? 'Menyimpan…' : editingId ? 'Simpan perubahan' : 'Buat jadwal'}
          </button>
          {editingId && (
            <button type="button" className="btn-ghost w-full !py-1 !text-xs" onClick={reset}>Batal ubah</button>
          )}
        </form>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}
