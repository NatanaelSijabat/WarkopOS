# WarkopOS Panduan Operasional Staf

Panduan ini untuk pemilik warkop, waiter, barista/dapur, kasir, dan pelanggan. Gunakan bahasa sehari-hari; tidak perlu memahami teknologi.

## Masuk (semua staf)

1. Buka halaman WarkopOS di browser.
2. Masukkan email staf dan kata sandi yang diberikan pemilik.
3. Klik **Masuk**.
4. Jika lupa kata sandi atau belum punya akun, hubungi pemilik warkop.

Setelah masuk,menu di samping/katasesuaikan dengan peran Anda. Jika Anda tidak melihat suatu menu, berarti peran Anda tidak diizinkan menggunakannya.

---

## Pemilik

### Memahami beranda

Beranda menampilkan penjualan hari ini, jumlah transaksi, meja aktif, dan pesanan yang sedang berjalan. Ini adalah ringkasan, bukan laporan akhir.

### Menambah atau mengubah menu

1. Klik **Menu**.
2. Untuk menambah kategori, isi nama kategori lalu klik **Tambah**.
3. Untuk menambah produk, pilih kategori, isi nama dan harga (rupiah penuh, tanpa titik), lalu klik **Tambah item**.
4. Untuk mengubah harga, ketik harga baru pada produk lalu klik **Simpan**. Riwayat pesanan lama tidak berubah.
5. Klik badge **Tersedia** atau **Habis** untuk mengubah ketersediaan produk.

### Membuat meja dan QR

1. Klik **QR Meja**.
2. Isi nomor meja dan nama tampilan, lalu klik **Buat & tampilkan QR**.
3. Tautan QR hanya ditampilkan sekali. Simpan atau salin segera.
4. Klik **Putar token** jika QR hilang/dicuri. Klik **Cabut** jika meja tidak boleh dipesan lewat QR.

### Membuat akun staf

1. Klik **Staf**.
2. Isi nama, email, kata sandi (minimal 8 karakter), dan peran.
3. Klik **Tambah**.

Peran:
- **Owner**: mengatur menu, meja, staf, laporan, pengaturan.
- **Waiter**: membuat dan mengelola pesanan, melihat meja.
- **Dapur/Barista**: melihat antrean pesanan dan mengubah status memasak. Tidak melihat uang/harga.
- **Kasir**: melihat bill dan menerima pembayaran. Kasir tidak dapat membuka atau menutup shift.

### Laporan

- **Ringkasan**: gambaran hari ini.
- **Laporan**: penjualan terkumpul, tunai vs QRIS, item terlaris, dan rekonsiliasi shift.
- **Penjualan terkumpul** adalah uang yang sudah dibayar. Pesanan yang belum dibayar tidak masuk.
- **Sisa/outstanding** adalah tagihan meja yang belum lunas.

### Riwayat

Klik **Riwayat** untuk melihat catatan perubahan pesanan, pembayaran, staf, dan pengaturan.

---

## Waiter

1. Masuk, lalu klik **Pesanan**.
2. Pesanan baru berstatus **Dikirim**. Nama meja ditampilkan di daftar.
3. Klik pesanan untuk melihat detail, lalu klik **Terima**.
4. Untuk pesanan bantuan, klik **+ Pesanan baru**, pilih meja, tambah item, lalu klik **Kirim**.
5. Gunakan tombol **Mulai buat**, **Siap disajikan**, atau **Tandai tersaji** sesuai tahap.
6. Tab **Berjalan**, **Siap**, **Selesai**, dan **Semua** membantu memisahkan pesanan.

Jika tombol tidak muncul, muat ulang halaman. Jika pesanan berubah karena staf lain, sistem akan meminta Anda mencoba lagi.

---

## Dapur / Barista

1. Masuk, lalu klik **Pesanan**.
2. Lihat pesanan yang masih berjalan beserta jumlah dan catatan item.
3. Klik **Mulai buat** saat mulai menyiapkan.
4. Klik **Siap disajikan** setelah selesai.
5. Pesanan yang sudah **Tersaji** hilang dari antrean aktif.

Anda tidak melihat harga atau total uang. Itu memang disengaja.

---

## Kasir

### Membuka shift (owner)

1. Owner membuat jadwal di menu **Jadwal Shift**: nama shift, jam mulai/selesai, hari kerja, dan daftar staf yang bertugas.
2. Klik **Kasir & Bill**. Jika belum ada shift, owner memilih **Kasir PIC** penanggung jawab laci, **Jadwal shift**, mengisi **Kas awal**, lalu klik **Buka shift**.
3. Jika shift dibuka di luar jam jadwal, sistem memberi peringatan tetapi tetap mengizinkan.
4. Seluruh staf yang ditugaskan pada jadwal tercatat dalam roster shift. Pembayaran baru ditolak selama belum ada shift aktif.

### Membaca bill

1. Di daftar **Bill terbuka**, pilih meja.
2. Perhatikan **Total tagihan**, **Sudah dibayar**, dan **Sisa**.
3. Sisa harus nol sebelum sesi ditutup.

### Pembayaran tunai

1. Isi **Uang diterima** dengan jumlah uang yang benar-benar diterima.
2. Sistem menampilkan kembalian. Klik **Catat pembayaran**.
3. Jika uang kurang dari tagihan, pesan akan muncul dan pembayaran tidak dicatat.

### QRIS statis

1. Klik **Buat tagihan QRIS**. Sistem menampilkan nominal dan instruksi.
2. Tagihan tetap **Menunggu verifikasi** sampai Anda memeriksa pembayaran di aplikasi merchant warkop.
3. Setelah yakin uang masuk, klik **Verifikasi**. Klik **Tolak** jika pembayaran tidak valid.
4. Sistem tidak otomatis mengecek QRIS dan tidak mempercayai tangkapan layar.

### Menutup sesi dan shift

1. Setelah sisa nol, klik **Tutup sesi & meja**.
2. Untuk menutup shift, owner mengisi **Uang di laci** lalu klik **Tutup shift**. Kasir tidak memiliki tombol ini.
3. Sistem menampilkan kas awal, total tunai, QRIS, kas yang diharapkan, dan selisih. Selisih nol berarti cocok.

---

## Pelanggan

1. Buka tautan QR meja dari meja Anda.
2. Lihat nama warkop dan nomor meja di bagian atas.
3. Pilih menu, lalu gunakan **+ Tambah**, **+**, dan **−** untuk mengatur jumlah.
4. Isi catatan jika perlu, lalu klik **Kirim pesanan**.
5. Klik **Lihat status pesanan** untuk melihat tahap: Dikirim, Diterima, Dibuat, Siap, Tersaji.
6. QRIS statis sudah dicetak dan ditempel di meja. Pindai QR di meja dengan aplikasi QRIS, bayar sesuai tagihan, lalu beri tahu kasir untuk diverifikasi.
7. Jika perlu bantuan, klik **Panggil waiter**.

Jika QR tidak berfungsi, berarti tautan dicabut atau salah. Hubungi waiter/kasir.

---

## Mengatasi masalah umum

| Masalah | Tindakan |
|---|---|
| Lupa kata sandi | Hubungi pemilik warkop |
| Halaman kosong/loading lama | Muat ulang halaman; jika tetap, beri tahu staf lain |
| Tombol tidak merespons | Tunggu sebentar, muat ulang, lalu coba lagi |
| Pesanan “gagal” karena berubah | Muat ulang dan gunakan data terbaru |
| Uang kurang saat bayar tunai | Minta uang tambahan lalu ulangi |
| QRIS sudah dibayar tapi masih menunggu | Verifikasi manual di aplikasi merchant, lalu klik Verifikasi |
| QR meja tidak berfungsi | Minta QR baru dari pemilik |
| Tidak melihat menu tertentu | Peran Anda mungkin tidak diizinkan; hubungi pemilik |
