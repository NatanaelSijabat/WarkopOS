'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, patch, post, type Category } from '@/lib/api';
import { EmptyState, ErrorBox, Loading, Notice, PageHeader, useNotice } from '@/components/ui';

export default function MenuPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const notice = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ categories: Category[] }>('/owner/categories');
      setCategories(data.categories);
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

  async function toggle(id: string, isAvailable: boolean) {
    try {
      await patch(`/owner/menu-items/${id}`, { isAvailable });
      notice.ok(isAvailable ? 'Item tersedia' : 'Item ditandai habis');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  async function savePrice(id: string, price: number) {
    if (!Number.isInteger(price) || price < 0) return notice.fail(new Error('Harga tidak valid'));
    try {
      await patch(`/owner/menu-items/${id}`, { price });
      notice.ok('Harga diperbarui (riwayat pesanan tidak berubah)');
      await load();
    } catch (cause) {
      notice.fail(cause);
    }
  }

  if (error) return <ErrorBox error={error} onRetry={() => void load()} />;
  if (loading) return <Loading label="Memuat menu…" />;

  return (
    <>
      <PageHeader title="Menu" subtitle="Kategori, harga, dan ketersediaan item." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          {categories.length === 0 && <EmptyState title="Belum ada kategori" hint="Tambahkan kategori di panel sebelah kanan." />}
          {categories.map((category) => (
            <section key={category.id} className="card p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-bold">{category.name}</h2>
                <span className="text-xs text-muted">{category.items.length} item</span>
              </div>
              {category.items.length === 0 ? (
                <p className="text-sm text-muted">Belum ada item.</p>
              ) : (
                <div className="divide-y divide-line">
                  {category.items.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-40 flex-1">
                        <p className="text-sm font-semibold">{item.name}</p>
                        <p className="text-xs text-muted">{item.description || '—'} · {item.station}</p>
                      </div>
                      <PriceEditor id={item.id} price={item.price} onSave={savePrice} />
                      <button
                        className={`badge ${item.isAvailable ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}
                        onClick={() => void toggle(item.id, !item.isAvailable)}
                      >
                        {item.isAvailable ? 'Tersedia' : 'Habis'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
        <div className="space-y-5">
          <AddCategory onCreated={load} onError={notice.fail} />
          <AddItem categories={categories} onCreated={load} onError={notice.fail} />
        </div>
      </div>
      <Notice notice={notice.notice} />
    </>
  );
}

function PriceEditor({ id, price, onSave }: { id: string; price: number; onSave: (id: string, price: number) => void }) {
  const [value, setValue] = useState(String(price));
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted">Rp</span>
      <input
        className="input !w-24 !py-1.5 !text-xs"
        type="number"
        min="0"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button className="btn-secondary !px-2 !py-1.5 !text-xs" onClick={() => void onSave(id, Number(value))}>
        Simpan
      </button>
    </div>
  );
}

function AddCategory({ onCreated, onError }: { onCreated: () => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await post('/owner/categories', { name, sortOrder: 99 });
      setName('');
      onCreated();
    } catch (cause) {
      onError(cause);
    }
  }
  return (
    <form className="card space-y-3 p-5" onSubmit={submit}>
      <h2 className="font-bold">Tambah kategori</h2>
      <input className="input" placeholder="Nama kategori" value={name} onChange={(e) => setName(e.target.value)} required />
      <button className="btn-primary w-full !py-2 !text-xs">Tambah</button>
    </form>
  );
}

function AddItem({
  categories,
  onCreated,
  onError,
}: {
  categories: Category[];
  onCreated: () => void;
  onError: (e: unknown) => void;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [station, setStation] = useState('DEFAULT');

  useEffect(() => {
    if (!categoryId && categories[0]) setCategoryId(categories[0].id);
  }, [categories, categoryId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await post('/owner/menu-items', { name, price: Number(price), categoryId, station });
      setName('');
      setPrice('');
      onCreated();
    } catch (cause) {
      onError(cause);
    }
  }
  return (
    <form className="card space-y-3 p-5" onSubmit={submit}>
      <h2 className="font-bold">Tambah item</h2>
      <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
        {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select>
      <input className="input" placeholder="Nama item" value={name} onChange={(e) => setName(e.target.value)} required />
      <input className="input" type="number" min="0" placeholder="Harga (Rp)" value={price} onChange={(e) => setPrice(e.target.value)} required />
      <input className="input" placeholder="Stasiun (DEFAULT/DAPUR/BAR)" value={station} onChange={(e) => setStation(e.target.value)} />
      <button className="btn-primary w-full !py-2 !text-xs" disabled={!categoryId}>Tambah item</button>
    </form>
  );
}
