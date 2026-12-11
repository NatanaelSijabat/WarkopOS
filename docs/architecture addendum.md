# WarkopOS — Architecture Addendum
## Super Admin, Owner Configuration, Multi-Tenant Membership & Role Management

**Dokumen:** Architecture Addendum  
**Produk:** WarkopOS  
**Status:** Proposed Baseline — Disepakati untuk menjadi acuan implementasi  
**Tujuan:** Menambahkan arsitektur pengelolaan platform SaaS tanpa menghilangkan atau merusak fondasi MVP yang sudah ada.

---

# 1. Latar Belakang

WarkopOS dikembangkan sebagai platform SaaS multi-tenant untuk bisnis warkop dan F&B.

Seiring bertambahnya Owner, outlet, dan pengguna, sistem membutuhkan pengelolaan terpusat melalui Super Admin, sekaligus memastikan setiap bisnis memiliki lingkungan operasional yang terisolasi.

Selain itu, terdapat kondisi ketika satu orang menjalankan beberapa tanggung jawab sekaligus, misalnya Owner yang juga bertindak sebagai Manager.

Oleh karena itu, sistem tidak boleh mengasumsikan bahwa satu akun hanya memiliki satu role.

Arsitektur tambahan ini menetapkan pendekatan:

**Single User Identity + Multi-Tenant Membership + Multiple Roles + Permission-Based Access Control.**

# 2. Tujuan Arsitektur

1. Menyediakan pusat pengelolaan platform melalui Super Admin.
2. Mengelola hubungan kerja sama antara WarkopOS dan Owner.
3. Mengatur PKS, paket, modul, kuota, dan subscription.
4. Menjamin isolasi data antar-Tenant.
5. Mendukung satu pengguna dengan beberapa role.
6. Mendukung satu pengguna yang memiliki membership pada beberapa Tenant.
7. Membatasi akses operasional berdasarkan outlet.
8. Menjamin otorisasi dilakukan di backend.
9. Mencatat perubahan konfigurasi dan aktivitas administratif.
10. Menjaga kompatibilitas dengan MVP yang sudah ada.

# 3. Prinsip Arsitektur yang Disepakati

| Area | Keputusan |
|---|---|
| Platform | Multi-tenant SaaS |
| Super Admin | Pengelola tingkat platform |
| Owner | Pengelola bisnis dan Tenant miliknya |
| Tenant | Batas isolasi data bisnis |
| Outlet | Unit operasional di dalam Tenant |
| User Identity | Satu akun identitas per orang |
| Membership | Satu User dapat memiliki beberapa Membership |
| Multiple Roles | Satu Membership dapat memiliki beberapa Role |
| Permission | Ditentukan berdasarkan Role dan kebijakan akses |
| Outlet Scope | Akses dibatasi berdasarkan penugasan outlet |
| Entitlement | Menentukan modul dan kuota Tenant |
| PKS | Menjadi dasar kesepakatan bisnis |
| Audit | Perubahan penting harus tercatat |

## 3.1 Hubungan Owner dan Tenant

Keputusan default:

- Satu Owner memiliki satu Tenant.
- Satu Tenant dapat memiliki banyak Outlet.
- Satu Tenant dapat memiliki banyak User.
- Satu User dapat menjadi anggota beberapa Tenant.
- Satu User dapat memiliki beberapa Role dalam satu Tenant.

Perubahan kepemilikan Tenant harus melalui proses resmi dan tidak boleh sekadar mengganti role akun.

# 4. Arsitektur Hierarki Platform

```text
WARKOPOS PLATFORM
│
└── SUPER ADMIN
    │
    ├── Platform Dashboard
    ├── Owner Management
    ├── Tenant Management
    ├── Partnership & PKS
    ├── Package Management
    ├── Module & Entitlement Management
    ├── Subscription & Billing
    ├── Support Management
    ├── Security & Access Control
    ├── Platform Monitoring
    └── Audit & Data Governance

TENANT A
│
├── Owner A
│   ├── OWNER
│   └── MANAGER
│
├── Outlet A1
│   ├── Manager A1
│   ├── Cashier A1
│   ├── Waiter A1
│   └── Kitchen A1
│
└── Outlet A2
    ├── Manager A2
    ├── Cashier A2
    ├── Waiter A2
    ├── Waiter A2
    └── Kitchen A2

TENANT B
│
├── Owner B
├── Outlet B1
└── Staff B1
```

Tenant A dan Tenant B merupakan lingkungan bisnis yang terisolasi.

# 5. Super Admin Dashboard

Super Admin menggunakan dashboard terpisah dari Owner dan Staff.

Super Admin bertanggung jawab terhadap seluruh ekosistem WarkopOS.

## 5.1 Dashboard Overview

Informasi yang ditampilkan:

- Total Owner.
- Total Tenant.
- Total Tenant aktif.
- Total Outlet.
- Total pengguna.
- Total subscription aktif.
- Tenant dalam masa trial.
- Tenant mendekati tanggal kedaluwarsa.
- PKS menunggu persetujuan.
- PKS akan berakhir.
- Ringkasan pendapatan subscription.
- Status layanan platform.
- Ringkasan gangguan dan support ticket.

Data transaksi bisnis Owner ditampilkan secara agregat kecuali terdapat kebutuhan akses detail yang sah dan tercatat.

## 5.2 Owner & Tenant Management

Fungsi:

- Membuat Owner.
- Melihat daftar Owner.
- Melihat profil Owner.
- Menghubungkan Owner dengan Tenant.
- Mengelola status Owner.
- Mengelola informasi bisnis.
- Mengelola PIC.
- Melihat seluruh Outlet dalam Tenant.
- Melihat jumlah pengguna.
- Mengaktifkan dan menangguhkan Tenant.
- Mengelola perubahan kepemilikan.

Status Tenant:

- DRAFT
- PENDING_VERIFICATION
- TRIAL
- ACTIVE
- SUSPENDED
- EXPIRED
- TERMINATED

Setiap perubahan status harus menyimpan alasan, pelaku, waktu, dan dampak akses.

## 5.3 Partnership & PKS Management

Super Admin mengelola perjanjian kerja sama.

Informasi PKS:

- Nomor PKS.
- Tenant terkait.
- Identitas para pihak.
- Tanggal perjanjian.
- Tanggal mulai berlaku.
- Tanggal berakhir.
- Model kerja sama.
- Nilai kerja sama.
- Ketentuan paket.
- Ketentuan modul.
- Ketentuan kuota.
- Dokumen PKS.
- Status persetujuan.
- PIC masing-masing pihak.

Status PKS:

- DRAFT
- PENDING_APPROVAL
- ACTIVE
- EXPIRED
- TERMINATED

Fitur tambahan:

- Upload dokumen.
- Version history.
- Renewal.
- Pengingat masa berlaku.
- Riwayat persetujuan.
- Catatan perubahan perjanjian.

Dokumen PKS yang telah disetujui tidak boleh ditimpa tanpa mempertahankan versi sebelumnya.

## 5.4 Package Management

Super Admin dapat membuat dan mengelola paket WarkopOS.

Contoh paket:

- Starter.
- Professional.
- Enterprise.
- Custom.

Konfigurasi paket:

- Nama paket.
- Deskripsi.
- Harga.
- Siklus pembayaran.
- Daftar modul.
- Batas outlet.
- Batas karyawan.
- Batas meja.
- Batas storage.
- Batas penggunaan transaksi jika diperlukan.
- Masa trial.
- Status paket.

Paket merupakan template entitlement, bukan satu-satunya sumber hak akses.

## 5.5 Module & Feature Access Management

Super Admin menentukan modul yang tersedia untuk setiap Tenant.

Contoh modul:

| Modul | Fungsi |
|---|---|
| POS | Penjualan dan transaksi |
| Table Management | Pengelolaan meja |
| Order Management | Pengelolaan pesanan |
| Kitchen Display | Antrean dapur |
| Cashier & Payment | Pembayaran |
| Employee Management | Pengelolaan karyawan |
| Inventory | Pengelolaan stok |
| Reports | Laporan |
| Business Analytics | Analisis bisnis |
| Multi Outlet | Pengelolaan banyak outlet |
| API Integration | Integrasi eksternal |

Konfigurasi akses:

- Mengaktifkan modul.
- Menonaktifkan modul.
- Feature override per Tenant.
- Akses beta.
- Masa berlaku fitur.
- Kuota fitur.
- Riwayat perubahan entitlement.

Paket menjadi default. Super Admin dapat memberikan pengecualian berdasarkan PKS atau persetujuan khusus.

## 5.6 Subscription & Billing

Fitur:

- Subscription per Tenant.
- Harga khusus.
- Siklus pembayaran.
- Invoice.
- Riwayat pembayaran.
- Diskon.
- Promo.
- Grace period.
- Renewal.
- Status pembayaran.
- Penghentian subscription.

Pembayaran subscription WarkopOS harus dipisahkan dari transaksi penjualan bisnis Owner melalui POS.

## 5.7 Support & Customer Success

Fitur:

- Support ticket.
- Kategori masalah.
- Prioritas.
- Penugasan petugas.
- SLA.
- Riwayat komunikasi.
- Catatan internal.
- Status penyelesaian.
- PIC Customer Success.

## 5.8 Platform Monitoring

Informasi:

- API health.
- Database health.
- Service status.
- Error monitoring.
- Resource utilization.
- Storage utilization.
- Ringkasan aktivitas Tenant.
- Penggunaan modul.
- Tenant yang tidak aktif.

## 5.9 Security & Admin Management

Fitur:

- Pengelolaan akun Super Admin.
- Role Super Admin.
- Permission granular.
- MFA.
- Session management.
- Login history.
- Audit log.
- Pencabutan akses.
- Controlled impersonation jika diperlukan.

Super Admin tidak otomatis memiliki akses tanpa batas ke seluruh data operasional Owner.

## 5.10 Data Governance

Fitur:

- Data export request.
- Data deletion request.
- Retention policy.
- Data access history.
- Tenant termination procedure.
- Backup dan recovery governance.
- Audit perubahan data.

Penghapusan data harus melalui kebijakan retensi, persetujuan, dan prosedur yang sesuai dengan kewajiban hukum dan perjanjian.

# 6. Owner Configuration

Setiap Owner memiliki halaman konfigurasi khusus di Super Admin.

Struktur halaman Owner Detail:

1. Overview.
2. Business Profile.
3. Partnership & PKS.
4. Package & Subscription.
5. Module Configuration.
6. Usage Limits.
7. Outlet Management.
8. User & Membership.
9. Support.
10. Audit Logs.

## 6.1 Business Profile

- Nama Owner.
- Nama bisnis.
- Nama brand.
- Email.
- Nomor telepon.
- Alamat.
- Identitas badan usaha jika ada.
- Status verifikasi.
- PIC WarkopOS.

## 6.2 Module Configuration

Super Admin dapat menentukan modul aktif berdasarkan paket dan pengecualian individual.

## 6.3 Usage Limits

Contoh:

| Limit | Contoh |
|---|---:|
| Outlet | 3 |
| Karyawan | 20 |
| Meja per Outlet | 50 |
| Storage | 5 GB |
| Retensi laporan | 12 bulan |

Nilai tersebut merupakan contoh konfigurasi, bukan batas final produk.

## 6.4 Outlet Configuration

- Daftar Outlet.
- Status Outlet.
- Kuota Outlet.
- Informasi Outlet.
- Pengaturan akses.
- Riwayat perubahan.

Owner tetap bertanggung jawab atas operasional Outlet miliknya.

# 7. User Identity & Membership Architecture

Ini merupakan perubahan arsitektur utama yang disepakati.

## 7.1 Single User Identity

Satu orang hanya membutuhkan satu identitas akun untuk login.

Contoh:

```text
User
- id
- name
- email
- phone
- passwordHash
- status
- createdAt
- updatedAt
```

Identitas User tidak secara langsung menentukan Tenant aktif.

## 7.2 Tenant Membership

Membership menghubungkan User dengan Tenant.

```text
TenantMembership
- id
- userId
- tenantId
- status
- createdAt
- updatedAt
```

Satu User dapat mempunyai beberapa Membership.

Contoh:

```text
User: Budi

Membership:
├── Tenant A
│   ├── OWNER
│   └── MANAGER
│
└── Tenant B
    └── MANAGER
```

## 7.3 Multiple Roles

Satu Membership dapat memiliki lebih dari satu Role.

Role awal:

- OWNER
- MANAGER
- CASHIER
- WAITER
- KITCHEN

Struktur konseptual:

```text
MembershipRole
- id
- membershipId
- roleId
- assignedBy
- assignedAt
```

Role OWNER harus diberikan melalui proses kepemilikan yang sah atau otorisasi Super Admin.

Manager tidak dapat memberikan role OWNER kepada dirinya sendiri.

## 7.4 Outlet Assignment

Karyawan dapat diberikan akses ke satu atau beberapa Outlet.

```text
MembershipOutlet
- id
- membershipId
- outletId
- assignedAt
- assignedBy
```

Aturan:

- Owner secara default memiliki scope seluruh Outlet Tenant miliknya.
- Manager dapat ditugaskan ke satu atau beberapa Outlet.
- Cashier dapat dibatasi pada Outlet tertentu.
- Waiter dapat dibatasi pada Outlet tertentu.
- Kitchen dapat dibatasi pada Outlet tertentu.

Akses lintas Outlet harus diberikan secara eksplisit.

## 7.5 Role dan Permission

Role menentukan kumpulan permission default.

Contoh:

| Permission | Owner | Manager | Cashier | Waiter | Kitchen |
|---|---|---|---|---|---|
| Tenant configuration | Ya | Tidak | Tidak | Tidak | Tidak |
| Employee management | Ya | Sesuai izin | Tidak | Tidak | Tidak |
| View reports | Ya | Sesuai izin | Terbatas | Tidak | Tidak |
| Manage orders | Ya | Ya | Sesuai izin | Ya | Sesuai izin |
| Process payments | Ya | Sesuai izin | Ya | Tidak | Tidak |
| Kitchen queue | Ya | Ya | Tidak | Sesuai izin | Ya |
| Manage menu | Ya | Sesuai izin | Tidak | Tidak | Tidak |

Tabel ini merupakan baseline permission. Implementasi final harus menggunakan permission granular dan tidak hanya memeriksa nama Role.

## 7.6 Owner + Manager

Owner boleh menjalankan tanggung jawab Manager menggunakan akun yang sama.

Contoh:

```text
Budi
│
├── User Identity: USR-001
│
└── Membership: Tenant A
    ├── OWNER
    ├── MANAGER
    ├── Outlet A1
    └── Outlet A2
```

Sistem tidak membuat akun kedua hanya karena Owner menjalankan fungsi Manager.

Permission efektif merupakan gabungan permission dari Role yang dimiliki, dengan pembatasan oleh Tenant, Outlet, status akun, dan Entitlement.

# 8. Tenant Isolation & Security

Tenant Isolation merupakan persyaratan keamanan fundamental.

## 8.1 Server-Side Tenant Resolution

Server harus menentukan Tenant berdasarkan Membership dan konteks sesi yang tervalidasi.

Jangan mempercayai nilai `tenantId` dari:

- Request body.
- Query parameter.
- URL.
- Local storage.
- Header yang dikirim pengguna tanpa validasi.

## 8.2 API Isolation

Setiap request harus memvalidasi:

1. User terautentikasi.
2. Session masih aktif.
3. Membership aktif.
4. Tenant context sah.
5. Role dan permission mencukupi.
6. Outlet scope mencukupi jika berlaku.
7. Entitlement mengizinkan modul yang diminta.

## 8.3 Database Isolation

Semua data operasional yang dimiliki Tenant harus memiliki relasi Tenant yang dapat diverifikasi.

Contoh:

- Orders.
- Payments.
- Tables.
- Table Sessions.
- Menus.
- Employees.
- Shifts.
- Reports.
- Audit Logs.
- Inventory.

Query wajib dibatasi berdasarkan Tenant yang sudah divalidasi.

Gunakan relasi dan constraint database untuk membantu menjaga konsistensi Tenant dan Outlet. Jangan hanya mengandalkan filter frontend.

## 8.4 Session Security

Session harus terikat dengan identitas User dan konteks Membership yang sah.

Pergantian Tenant harus:

- Memvalidasi Membership tujuan.
- Memvalidasi status Membership.
- Membuat atau memperbarui konteks sesi secara aman.
- Memvalidasi ulang permission dan outlet scope.
- Tidak mempertahankan hak akses Tenant sebelumnya.

Perubahan Role, Membership, atau status akun harus berdampak terhadap otorisasi berikutnya, termasuk pencabutan sesi yang relevan.

## 8.5 Cross-Tenant Access Prevention

Contoh hasil yang wajib:

| Skenario | Hasil |
|---|---|
| Cashier A membaca transaksi A | Allow |
| Cashier A membaca transaksi B | Deny |
| Waiter A mengubah Order B | Deny |
| Kitchen A melihat antrean B | Deny |
| Manager A melihat laporan B | Deny |
| Owner A mengakses Tenant B tanpa Membership | Deny |

## 8.6 Controlled Impersonation

Jika Super Admin perlu membantu Owner:

- Harus ada alasan akses.
- Harus ada otorisasi.
- Harus ada batas waktu.
- Harus ada indikator bahwa akses bantuan sedang aktif.
- Harus ada audit log.
- Tidak boleh menjadi akses tersembunyi.
- Harus dapat dihentikan dan dicabut.

Impersonation bukan mekanisme untuk melewati Tenant Isolation.

# 9. PKS, Package, Subscription & Entitlement Relationship

Tiga lapisan berikut harus dibedakan.

## 9.1 PKS

Menentukan ketentuan kerja sama yang disepakati secara bisnis.

## 9.2 Package & Subscription

Menentukan produk dan ketentuan komersial yang diberikan.

## 9.3 Entitlement

Menentukan hak akses aktual yang diterapkan sistem.

Contoh:

```text
PKS
├── Professional
├── 3 Outlet
├── Inventory Enabled
└── Valid Until: 31 December 2027

Subscription
└── Active

Entitlement
├── POS: Enabled
├── Kitchen: Enabled
├── Inventory: Enabled
├── Outlet Limit: 3
└── Expiration: 31 December 2027
```

Perubahan entitlement harus memiliki sumber perubahan dan histori.

Jangan sampai konfigurasi akses aktual berbeda dari kesepakatan tanpa persetujuan dan pencatatan.

# 10. Tenant Lifecycle

Siklus hidup Tenant:

```text
REGISTRATION
     |
     v
VERIFICATION
     |
     v
PKS AGREEMENT
     |
     v
PACKAGE ASSIGNMENT
     |
     v
ENTITLEMENT CONFIGURATION
     |
     v
TENANT ACTIVATION
     |
     v
OWNER & STAFF SETUP
     |
     v
OPERATIONAL MONITORING
     |
     +------> RENEWAL
     |
     +------> SUSPENSION
     |
     +------> TERMINATION
```

Setiap transisi status harus mempunyai aturan dan audit.

Suspend atau termination tidak boleh otomatis menghapus data bisnis.

Dampak terhadap akses, ekspor data, retensi, dan penghentian layanan harus mengikuti kebijakan serta PKS.

# 11. Audit Log Requirements

Aktivitas berikut wajib dicatat:

- Pembuatan Owner.
- Pembuatan Tenant.
- Perubahan PKS.
- Perubahan paket.
- Perubahan entitlement.
- Perubahan kuota.
- Aktivasi dan suspend Tenant.
- Pemberian atau pencabutan Role.
- Perubahan Outlet Assignment.
- Perubahan Membership.
- Login dan pencabutan sesi yang relevan.
- Controlled impersonation.
- Akses administratif terhadap data Tenant.
- Permintaan ekspor dan penghapusan data.

Informasi minimal:

```text
AuditLog
- id
- actorUserId
- tenantId
- action
- resourceType
- resourceId
- beforeValue
- afterValue
- reason
- requestId
- createdAt
```

Audit log harus memiliki proteksi terhadap perubahan atau penghapusan tanpa otorisasi.

# 12. Struktur Navigasi Dashboard

## 12.1 Super Admin

```text
Super Admin
│
├── Dashboard
├── Platform Monitoring
│
├── Business Management
│   ├── Owners
│   ├── Tenants
│   ├── Outlets
│   └── Partnership & PKS
│
├── Product Management
│   ├── Packages
│   ├── Modules
│   ├── Feature Access
│   └── Entitlements
│
├── Revenue Management
│   ├── Subscriptions
│   ├── Invoices
│   └── Payments
│
├── Operations
│   ├── Support Tickets
│   ├── Announcements
│   └── Customer Success
│
├── Security
│   ├── Admin Users
│   ├── Roles & Permissions
│   ├── Sessions
│   └── Audit Logs
│
└── Data Governance
    ├── Export Requests
    ├── Retention
    └── Deletion Requests
```

## 12.2 Owner

```text
Owner Dashboard
│
├── Overview
├── Outlet Management
├── Employee Management
├── Menu Management
├── Table Management
├── Order Management
├── Cashier & Payments
├── Kitchen Display
├── Shift Management
├── Reports
├── Business Settings
└── Subscription & Services
```

Modul yang ditampilkan harus mengikuti Entitlement Tenant.

## 12.3 Staff

```text
Staff Dashboard
│
├── Manager
├── Cashier
├── Waiter
└── Kitchen
```

Setiap Staff hanya melihat modul sesuai Permission dan Outlet Assignment.

# 13. Rekomendasi Model Data Konseptual

Entitas tambahan yang perlu dipertimbangkan:

| Entitas | Tanggung jawab |
|---|---|
| User | Identitas akun |
| Tenant | Lingkungan bisnis |
| TenantOwnership | Catatan kepemilikan Tenant |
| TenantMembership | Hubungan User dengan Tenant |
| Role | Definisi role |
| Permission | Definisi tindakan |
| MembershipRole | Role yang dimiliki Membership |
| RolePermission | Permission yang diberikan Role |
| Outlet | Unit bisnis |
| MembershipOutlet | Penugasan akses Outlet |
| Plan | Paket produk |
| Subscription | Langganan Tenant |
| Contract | PKS |
| Entitlement | Hak akses aktual |
| TenantFeatureOverride | Pengecualian fitur Tenant |
| AuditLog | Jejak perubahan |

Nama dan bentuk tabel final harus disesuaikan setelah audit schema MVP. Jangan langsung membuat migration berdasarkan dokumen ini tanpa memeriksa model data yang sudah ada.

# 14. Acceptance Criteria

Implementasi tidak dianggap selesai hanya karena UI berhasil ditampilkan.

## 14.1 Identity & Membership

- [ ] Satu User dapat memiliki beberapa Membership.
- [ ] Satu Membership dapat memiliki beberapa Role.
- [ ] Owner dapat sekaligus menjalankan fungsi Manager.
- [ ] Satu User dapat berpindah Tenant melalui Membership yang sah.
- [ ] Membership nonaktif tidak dapat digunakan.
- [ ] Perubahan kepemilikan memiliki prosedur resmi.

## 14.2 Role & Permission

- [ ] Permission diperiksa di backend.
- [ ] Role tidak dapat dinaikkan melalui manipulasi request.
- [ ] Manager tidak otomatis memiliki permission Owner.
- [ ] Role OWNER tidak dapat diberikan oleh pengguna biasa.
- [ ] Outlet scope diperiksa pada setiap operasi yang relevan.

## 14.3 Tenant Isolation

- [ ] Tidak ada akses data lintas Tenant.
- [ ] Manipulasi URL tidak melewati isolasi.
- [ ] Manipulasi ID tidak melewati isolasi.
- [ ] Manipulasi token tidak melewati isolasi.
- [ ] API membaca Tenant dari konteks terverifikasi.
- [ ] Database query dibatasi berdasarkan Tenant.
- [ ] Background job juga menjaga konteks Tenant.
- [ ] File dan dokumen tenant tidak dapat diakses lintas Tenant.

## 14.4 Super Admin

- [ ] Super Admin dapat mengelola Owner dan Tenant.
- [ ] Super Admin dapat mengelola PKS.
- [ ] Super Admin dapat membuat paket.
- [ ] Super Admin dapat mengatur modul.
- [ ] Super Admin dapat mengatur kuota.
- [ ] Super Admin dapat mengelola subscription.
- [ ] Super Admin dapat mengelola status Tenant.
- [ ] Seluruh perubahan administratif tercatat.

## 14.5 Entitlement

- [ ] Paket menghasilkan entitlement yang benar.
- [ ] Custom override dapat diterapkan per Tenant.
- [ ] Perubahan PKS tidak menghapus histori sebelumnya.
- [ ] Subscription dan entitlement memiliki status konsisten.
- [ ] Fitur yang tidak diizinkan tidak dapat dipanggil melalui API.

## 14.6 Regression

- [ ] Fitur POS yang sudah ada tetap berjalan.
- [ ] Order dan pembayaran tidak mengalami regresi.
- [ ] Shift dan laporan tetap benar.
- [ ] QRIS manual tetap berjalan sesuai implementasi.
- [ ] Audit log lama tidak hilang.
- [ ] Backup dan restore tetap dapat digunakan.

# 15. Tahapan Implementasi

## Phase 0 — Existing MVP Architecture Audit

Tujuan: memahami implementasi sekarang sebelum melakukan perubahan.

Aktivitas:

- Audit Prisma schema.
- Audit User, Tenant, Outlet, dan Role.
- Audit authentication/session.
- Audit API authorization.
- Audit Tenant isolation.
- Audit database constraints.
- Audit existing tests.
- Identifikasi perubahan yang diperlukan.
- Susun migration strategy.

**Output:** Architecture Gap Analysis.

Tidak ada perubahan kode pada fase ini.

## Phase 1 — Identity & Membership Foundation

- Implementasi atau penyesuaian User Identity.
- Tenant Membership.
- Multiple Roles.
- Outlet Assignment.
- Tenant context.
- Permission resolution.
- Session validation.

## Phase 2 — Super Admin Foundation

- Super Admin authentication.
- Super Admin roles.
- Dashboard overview.
- Owner Management.
- Tenant Management.
- Admin audit.

## Phase 3 — Business & Partnership

- PKS Management.
- Package Management.
- Subscription Management.
- Owner Configuration.
- Renewal workflow.

## Phase 4 — Module & Entitlement

- Module registry.
- Package entitlement.
- Custom override.
- Usage limits.
- Entitlement enforcement di API.

## Phase 5 — Owner & Staff Access

- Owner Dashboard.
- Employee Management.
- Multi-role assignment.
- Outlet assignment.
- Role-based navigation.
- Permission enforcement.

## Phase 6 — Security & Validation

- Cross-tenant security tests.
- Cross-outlet security tests.
- Session revocation.
- Permission regression.
- Entitlement tests.
- PostgreSQL validation.
- Browser E2E.
- Backup dan restore validation.

# 16. Aturan Perubahan dan Keselamatan Implementasi

Seluruh pengembangan harus mematuhi aturan berikut:

1. Pertahankan fitur MVP yang sudah berjalan.
2. Jangan menghapus perubahan lokal yang sudah ada.
3. Jangan melakukan deploy.
4. Jangan melakukan push.
5. Jangan mengubah Git history.
6. Jangan menghapus database atau data bisnis.
7. Jangan melakukan reset database.
8. Migration harus direncanakan dan diuji menggunakan database disposable.
9. Perubahan schema harus mempertahankan kompatibilitas data yang sudah ada.
10. Jangan melakukan instalasi atau upgrade dependency tanpa kebutuhan yang jelas dan persetujuan.
11. Jangan mengklaim fitur selesai tanpa pengujian.
12. Setiap fase harus menghasilkan laporan perubahan, hasil pengujian, risiko, dan keputusan fase berikutnya.

# 17. Batasan dan Hal yang Belum Diputuskan

Dokumen ini belum menetapkan:

- Harga final paket.
- Formula revenue sharing.
- Format legal final PKS.
- Provider pembayaran subscription.
- Kebijakan pajak.
- Kebijakan retensi data final.
- Detail SLA.
- Mekanisme persetujuan perubahan kepemilikan.
- Apakah custom permission per pengguna akan didukung atau hanya permission berbasis Role.
- Kebijakan final mengenai akun lintas Tenant.

Hal-hal tersebut harus diputuskan sebelum modul terkait diimplementasikan.

# 18. Keputusan Arsitektur Final

Keputusan utama yang menjadi acuan:

**1. Platform**
- WarkopOS menggunakan satu platform SaaS multi-tenant.
- Super Admin memiliki dashboard khusus untuk pengelolaan platform.

**2. Tenant**
- Satu Owner memiliki satu Tenant sebagai model default.
- Satu Tenant dapat mempunyai banyak Outlet.
- Tenant menjadi batas isolasi data.

**3. User Identity**
- Satu orang memiliki satu akun identitas.
- Satu User dapat memiliki beberapa Membership.

**4. Multiple Roles**
- Satu Membership dapat mempunyai beberapa Role.
- Owner dapat sekaligus menjadi Manager.
- Tidak diperlukan akun terpisah untuk menjalankan dua tanggung jawab.

**5. Access Control**
- Permission dihitung dari Role dan kebijakan akses.
- Outlet Assignment membatasi akses operasional.
- Entitlement membatasi modul dan kuota.
- Semua otorisasi dilakukan di backend.

**6. Business Governance**
- Super Admin mengelola PKS, paket, subscription, modul, kuota, dan status Tenant.
- PKS dan subscription menjadi sumber aturan bisnis.
- Entitlement menjadi hak akses aktual sistem.

**7. Security**
- Tenant Isolation wajib diterapkan pada API, database, session, file, dan background job.
- Seluruh perubahan penting memiliki audit log.

**8. Implementation**
- Mulai dari audit arsitektur MVP.
- Lanjutkan bertahap.
- Jangan langsung melakukan refactor besar sebelum mengetahui kondisi implementasi saat ini.

---

**Dokumen ini menjadi baseline arsitektur tambahan WarkopOS. Implementasi teknis hanya dimulai setelah Phase 0 selesai dan hasil gap analysis disetujui.**