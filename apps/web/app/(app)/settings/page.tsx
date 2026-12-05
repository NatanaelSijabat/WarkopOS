'use client';

import { useEffect, useState } from 'react';
import { api, patch } from '@/lib/api';
import { ErrorBox, Loading, Notice, PageHeader, useNotice } from '@/components/ui';

interface Settings {
  name: string;
  timezone: string;
  businessDayCutoffHour: number;
  singleOpenSessionPerTable: boolean;
  allowOrderBeforeAcceptance: boolean;
  allowSplitPayment: boolean;
  requireOrderServedBeforeSessionClose: boolean;
  qrisMerchantName: string;
  qrisStaticPayload: string;
  qrisInstructions: string;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<unknown>(null);
  const notice = useNotice();

  useEffect(() => {
    api<Settings>('/owner/settings').then(setSettings).catch(setError);
  }, []);

  async function save(patchBody: Partial<Settings>) {
    try {
      const updated = await patch<Settings>('/owner/settings', patchBody);
      setSettings(updated);
      notice.ok('Pengaturan disimpan');
    } catch (cause) {
      notice.fail(cause);
    }
  }

  if (error) return <ErrorBox error={error} />;
  if (!settings) return <Loading label="Memuat pengaturan…" />;

  return (
    <>
      <PageHeader title="Pengaturan" subtitle="Nilai awal belum divalidasi dengan pemilik venue. Sesuaikan setelah diskusi." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4 p-5">
          <h2 className="font-bold">Profil & waktu</h2>
          <Field label="Nama bisnis" value={settings.name} onSave={(value) => void save({ name: value } as Partial<Settings>)} readOnly />
          <div>
            <label className="label">Timezone</label>
            <input className="input" value={settings.timezone} onChange={(e) => setSettings({ ...settings, timezone: e.target.value })} />
            <button className="btn-secondary mt-2 !py-1.5 !text-xs" onClick={() => void save({ timezone: settings.timezone })}>Simpan timezone</button>
          </div>
          <div>
            <label className="label">Batas hari bisnis (jam, 0–23)</label>
            <input className="input" type="number" min="0" max="23" value={settings.businessDayCutoffHour}
              onChange={(e) => setSettings({ ...settings, businessDayCutoffHour: Number(e.target.value) })} />
            <button className="btn-secondary mt-2 !py-1.5 !text-xs" onClick={() => void save({ businessDayCutoffHour: settings.businessDayCutoffHour })}>
              Simpan batas hari
            </button>
          </div>
          <Toggle label="Satu sesi aktif per meja" checked={settings.singleOpenSessionPerTable}
            onChange={(value) => { setSettings({ ...settings, singleOpenSessionPerTable: value }); void save({ singleOpenSessionPerTable: value }); }} />
          <Toggle label="Wajib tersaji sebelum sesi ditutup" checked={settings.requireOrderServedBeforeSessionClose}
            onChange={(value) => { setSettings({ ...settings, requireOrderServedBeforeSessionClose: value }); void save({ requireOrderServedBeforeSessionClose: value }); }} />
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-bold">QRIS statis</h2>
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            Sistem tidak menghubungi merchant QRIS. Pembayaran tetap berstatus menunggu verifikasi sampai kasir secara manual memeriksa melalui aplikasi merchant.
          </p>
          <Field label="Nama merchant" value={settings.qrisMerchantName} onSave={(value) => void save({ qrisMerchantName: value })} />
          <Field label="Payload/teks QR statis" value={settings.qrisStaticPayload} onSave={(value) => void save({ qrisStaticPayload: value })} />
          <div>
            <label className="label">Instruksi untuk kasir</label>
            <textarea className="input min-h-24 resize-y" value={settings.qrisInstructions}
              onChange={(e) => setSettings({ ...settings, qrisInstructions: e.target.value })} />
            <button className="btn-secondary mt-2 !py-1.5 !text-xs" onClick={() => void save({ qrisInstructions: settings.qrisInstructions })}>Simpan instruksi</button>
          </div>
        </section>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}

function Field({ label, value, onSave, readOnly = false }: { label: string; value: string; onSave: (value: string) => void; readOnly?: boolean }) {
  const [draft, setDraft] = useState(value);
  return (
    <div>
      <label className="label">{label}</label>
      <div className="flex gap-2">
        <input className="input" value={draft} readOnly={readOnly} onChange={(e) => setDraft(e.target.value)} />
        {!readOnly && <button className="btn-secondary !px-3 !py-2 !text-xs" onClick={() => onSave(draft)}>Simpan</button>}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
      <span>{label}</span>
      <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
