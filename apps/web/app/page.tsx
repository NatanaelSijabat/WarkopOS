import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-brand-50 to-slate-50">
      <div className="mx-auto max-w-5xl px-6 py-16 sm:py-24">
        <div className="mb-8 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 shadow-card ring-1 ring-brand-100">
          <span className="h-2 w-2 rounded-full bg-brand-500" /> Sistem operasional warkop
        </div>
        <h1 className="max-w-3xl text-4xl font-black leading-tight tracking-tight sm:text-6xl">
          Pesanan, dapur, kasir, dan laporan dalam satu alur kerja.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-muted">
          WarkopOS membantu warkop mencatat pesanan dari meja, mengoordinasikan dapur, mencatat
          pembayaran tunai dan QRIS statis, serta menyiapkan laporan harian.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/login" className="btn-primary !px-6 !py-3">
            Masuk sebagai staf
          </Link>
          <Link href="/t/demo-table-token-01" className="btn-secondary !px-6 !py-3">
            Coba pesanan pelanggan
          </Link>
        </div>
        <div className="mt-14 grid gap-4 sm:grid-cols-3">
          {[
            ['01', 'Pesan dari meja', 'Pelanggan memindai QR meja dan memesan lewat ponsel.'],
            ['02', 'Dapur & waiter', 'Status pesanan terlihat bersama, waiter tetap bisa membantu.'],
            ['03', 'Kasir & laporan', 'Bill tergabung per meja, QRIS diverifikasi manual oleh kasir.'],
          ].map(([number, title, body]) => (
            <div key={number} className="card p-5">
              <span className="text-xs font-bold text-brand-600">{number}</span>
              <h2 className="mt-2 font-bold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
