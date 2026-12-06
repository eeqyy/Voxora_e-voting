# PRD v2.0 & Desain Sistem: Web E-Voting & Penilaian Juri Lomba Paskibra

**Nama Produk:** E-Voting & Penilaian Juri Lomba Paskibra (LKBB)  
**Versi Dokumen:** 2.0 (Final Design Spec — Voting Publik Hybrid + Penilaian Juri Internal Admin untuk SMP & SMA)  
**Target Pengguna:** Panitia/Admin, Pendamping & Dewan Juri (via HP Admin), Penonton/Supporter, dan Operator Layar Panggung/MC  

---

## 1. Latar Belakang, Tujuan & Ruang Lingkup

### 1.1 Masalah & Intent
Dalam perlombaan Paskibra (LKBB) tingkat **SMP** dan **SMA**, panitia menghadapi dua kebutuhan utama pada hari pelaksanaan:
1. **Penilaian Dewan Juri (3–4 Juri):** Juri menilai setiap pasukan tepat setelah tampil. Juri tidak perlu membuat atau login akun aplikasi sendiri; pendamping juri (atau admin lapangan) mengoperasikan HP/tablet yang sudah masuk ke Dashboard Admin, menerima skor dari juri, lalu sistem langsung mengakumulasikan nilai menjadi peringkat resmi per jenjang (SMP dan SMA terpisah).
2. **Voting Publik Kategori Terfavorit (Hybrid):** Penonton/supporter mendukung pasukan/danton favorit mereka secara real-time untuk kategori *Terfavorit* terpisah per jenjang (SMP & SMA), menggunakan 1 suara gratis via Google OAuth plus opsi pembelian paket suara tambahan via QRIS untuk *fundraising* panitia, dengan hasil yang ditampilkan langsung di layar panggung (*Live Leaderboard*).

### 1.2 Tujuan (Goals)
- Menyediakan **modul Penilaian Juri di dalam Dashboard Admin** tanpa akun khusus juri, ramah layar HP (`360px–430px`) dan tablet, dengan pemisahan penuh jenjang **SMP** dan **SMA**.
- Mendukung **1 HP dipakai bergantian** maupun **3–4 HP pendamping login ke Dashboard Admin secara bersamaan** melalui pemilihan **Slot Juri (Juri 1 s.d. 3/4)** dengan proteksi agar data antar HP tidak saling menimpa diam-diam.
- Menyediakan **Voting Publik Hybrid** (1 suara gratis/akun Google/kategori + beli paket suara tambahan via QRIS Midtrans/Xendit) yang tahan lonjakan **1.000–5.000 pengguna bersamaan**.
- Menyediakan **Live Leaderboard 16:9** real-time untuk layar panggung (khusus Voting Publik) dengan fitur **Freeze Mode** menjelang pengumuman.
- Menyediakan **Audit Log** dan **Ekspor Berita Acara (PDF & Excel)** terpisah untuk Rekap Nilai Juri dan Rekap Voting Publik.

### 1.3 Bukan Tujuan (Non-Goals)
- Tidak ada pembuatan akun/kredensial terpisah untuk masing-masing juri maupun peserta/pelatih.
- Tidak menilai rincian puluhan butir gerakan individu (blangko PBB detail); input juri difokuskan pada **nilai per kategori utama** (misal *PBB*, *Variasi & Formasi*, *Danton*, *Kostum/Make-up*) ditambah penalti pasukan.
- Tidak mendukung OTP WhatsApp berbayar pada mode gratis (digantikan sepenuhnya oleh Google OAuth agar bebas biaya per pesan).
- Tidak dirancang sebagai server offline 100% tanpa internet (karena menggunakan Supabase cloud, Google OAuth, dan webhook QRIS), namun form input juri di HP Admin menyimpan *unsaved draft* di `localStorage` bila koneksi lapangan tersendat sesaat.

### 1.4 Anti-Goals (Hal yang Harus Dicegah)
- **Kebocoran nilai juri internal:** Nilai dewan juri dan peringkat juara utama/kategori **tidak boleh** muncul di API publik atau *Live Leaderboard* penonton sebelum pengumuman resmi.
- **Kebocoran momentum saat Freeze Mode:** Saat *Freeze Mode* aktif, layar panggung dan API publik tidak boleh menampilkan angka suara, peringkat, ataupun ticker dukungan terbaru yang membocorkan pergerakan suara.
- **Kehilangan/tertimpanya skor juri:** Ketika 3–4 pendamping menginput nilai dari HP berbeda secara bersamaan, penyimpanan satu juri tidak boleh menimpa skor juri lain, dan bentrok di slot juri yang sama harus memicu peringatan konfirmasi.
- **Suara ganda, webhook ganda, atau suara berbayar terbuang:** Satu akun Google tidak boleh mendapat lebih dari 1 suara gratis pada kategori yang sama; webhook QRIS duplikat tidak boleh menggandakan suara; pembayaran QRIS yang masuk terlambat setelah waktu tutup tidak boleh dihitung sebagai suara sah dan wajib tercatat untuk *refund*.
- **Tercampurnya jenjang SMP & SMA:** Peringkat juri maupun kategori voting favorit SMP dan SMA wajib terpisah jelas.

---

## 2. Pendekatan Arsitektur & Keputusan Teknis

### 2.1 Alternatif yang Dipertimbangkan
1. **Opsi 1 (Dipilih): Next.js Full-Stack (App Router) + Supabase (PostgreSQL, Auth, Realtime, Storage) + Midtrans/Xendit QRIS**
   - *Kelebihan:* Satu repo terintegrasi; PostgreSQL menjamin konsistensi ACID; Supabase Auth langsung menyediakan Google OAuth (pemilih) dan Email/Password (admin); Supabase Realtime menggerakkan *Live Leaderboard* tanpa setup Redis/Socket.io manual; mudah di-deploy ke Vercel.
   - *Trade-off:* Bergantung pada layanan cloud Supabase dan koneksi internet di lokasi lomba.
2. **Opsi 2: Next.js + Prisma + PostgreSQL Mandiri + Auth.js + Redis/SSE**
   - *Kelebihan:* Bebas vendor lock-in dan bisa di-host di VPS/server lokal sendiri.
   - *Trade-off:* Setup auth, storage foto, pub/sub real-time, dan maintenance infrastruktur lebih berat.
3. **Opsi 3: Frontend Next.js + Backend Go (Fiber) / Node (Fastify) Terpisah + Redis + Socket.io**
   - *Kelebihan:* Isolasi beban API tingkat lanjut.
   - *Trade-off:* Kompleksitas dua repo/service dan waktu pengerjaan jauh lebih besar; berlebihan untuk skala 1.000–5.000 pengguna aktif.

### 2.2 Keputusan Desain (Calls Made)
- **Model Akses Admin & Pendamping (`admin_users`):** Semua pengguna yang masuk ke Dashboard Admin memiliki satu level akses penuh Panitia/Admin (`admin_users`, tanpa RBAC berlapis dan tanpa akun terpisah untuk juri). Panitia bisa memakai 1 akun admin bersama di beberapa HP pendamping, atau membuat beberapa akun admin di Supabase Auth (1 per pendamping) bila ingin jejak audit per individu di `audit_logs`.
- **Payment Gateway QRIS:** Menggunakan **Midtrans Core API (QRIS)** sebagai implementasi default melalui interface/adapter pembayaran yang terisolasi agar mudah ditukar ke Xendit bila akun merchant berbeda.
- **Rate Limiting:** Menggunakan rate limiting di lapisan Next.js API Route / Middleware (berbasis IP + user/session window) pada endpoint vote publik dan pembuatan order QRIS.
- **Pemisahan Akumulasi Voting per Kategori:** Memindahkan cache jumlah suara dari `contingents` ke tabel `contingent_vote_totals (contingent_id, vote_category_id, total_votes)` agar skor antar kategori tidak bercampur.
- **Freeze Mode pada Ticker Panggung:** Saat `is_frozen = true`, voting publik (gratis & QRIS) **tetap dibuka** hingga `voting_end_at`, angka/peringkat di web publik & podium diganti ikon gembok, dan **ticker layar panggung dijeda / diganti teks netral** tanpa menampilkan nama pasukan atau jumlah suara masuk.

---

## 3. Persona & Akses Pengguna

1. **Panitia / Admin & Pendamping Juri:**
   - Login menggunakan akun Admin (Email + Password Supabase Auth; diverifikasi di server lewat tabel `admin_users`).
   - Mengelola event, jenjang, daftar kontingen, kategori voting, kategori penilaian juri, jadwal voting, *Freeze Mode*, penguncian nilai juri, status `LATE_PAID` untuk refund, audit log, dan ekspor berita acara.
   - Menggunakan menu **Penilaian Juri** di Dashboard Admin lewat HP/tablet untuk menginputkan nilai dari 3–4 juri tanpa membuat akun juri.
2. **Pemilih Publik (Penonton / Supporter):**
   - Akses halaman voting mobile-first via QR Code atau tautan.
   - Dapat memberikan **1 suara gratis** per kategori voting setelah login **Google OAuth** (otomatis mendapat jatah terpisah untuk kategori SMP dan SMA), dan dapat membeli **paket suara tambahan via QRIS** (baik saat login Google maupun tamu dengan nama pendukung opsional).
3. **Operator Layar Panggung / MC:**
   - Membuka halaman `/leaderboard/[slug]` mode layar penuh (`1920x1080` / 16:9) tanpa perlu login admin. Hanya menampilkan data Voting Publik (menghormati *Freeze Mode*).

---

## 4. Spesifikasi Fungsional Rinci

### 4.1 Manajemen Event, Jenjang & Kontingen (Admin)
- **Konfigurasi Event (`events`):**
  - Nama event, slug URL unik, status aktif.
  - Jadwal Voting Publik: `voting_start_at`, `voting_end_at`, serta toggle manual `is_frozen` (*Freeze Mode*).
  - Konfigurasi Paid Vote: `vote_price` (misal `2000` Rupiah per 1 suara), pilihan paket cepat (`1, 5, 10, 25` suara), dan toggle `free_vote_enabled` / `paid_vote_enabled`.
  - Konfigurasi Dewan Juri: `jury_count` (`3` atau `4`, atau 1–10 slot), `jury_slot_labels` (JSON array, default `["Juri 1", "Juri 2", "Juri 3", "Juri 4"]`), dan status `is_jury_locked` (kunci seluruh nilai juri untuk finalisasi berita acara).
- **Manajemen Kontingen (`contingents`):**
  - Wajib memilih **Jenjang (`division`)**: `'SMP'` atau `'SMA'`.
  - Nomor urut tampil (`display_number`, unik per `(event_id, division)`), nama sekolah/satuan (`school_name`), nama pasukan (`team_name`), asal kota/daerah (`origin_city`), foto pasukan (`photo_url` di Supabase Storage).

### 4.2 Modul Penilaian Juri di Dashboard Admin (Mobile-First)
- **Tanpa Akun Juri:** Semua aksi terjadi di rute terproteksi `/admin/scoring`. Tidak ada autentikasi terpisah untuk juri.
- **Konfigurasi Kategori Penilaian Juri (`jury_categories`):**
  - Admin dapat mengatur kategori penilaian per event (default saat buat event baru: **PBB**, **Variasi & Formasi**, **Danton**, **Kostum & Make-up**), urutan tampil (`sort_order`), serta batas minimal dan maksimal nilai per juri (`min_score`, `max_score`, misal `0` s.d. `100`).
- **Alur Input Cepat di HP Admin/Pendamping:**
  1. Admin memilih **Jenjang (`SMP` / `SMA`)** melalui tab atas yang besar.
  2. Tampil daftar pasukan sesuai nomor urut tampil dengan indikator progres juri (misal badge `0/4 Juri`, `2/4 Juri`, `4/4 Lengkap ✓`, total poin sementara, dan indikator jika ada penalti). Tersedia pencarian cepat nomor urut atau nama sekolah.
  3. Setelah memilih pasukan, admin memilih **Slot Juri** (`Juri 1`, `Juri 2`, `Juri 3`, `Juri 4` sesuai `jury_count` event). Slot yang sudah terisi menampilkan badge hijau beserta skor total dari juri tersebut.
  4. Muncul kartu input angka besar untuk setiap `jury_categories` (`inputmode="numeric"`, validasi `min_score..max_score`), disertai catatan opsional juri (`notes`).
  5. **Aturan Kelengkapan (All-or-Nothing per Slot Juri):** Untuk menyimpan satu slot juri, admin/pendamping **wajib mengisi seluruh aspek kategori** aktif pada slot tersebut dalam satu kali simpan. Dengan demikian, badge `X/4 Juri` selalu akurat mencerminkan juri yang telah mengisi lengkap.
  6. **Perlindungan Draft & Anti-Timpa Multi-HP:**
     - Perubahan yang belum disimpan otomatis tersimpan sebagai draft sementara di `localStorage` perangkat (`draft:<event_id>:<contingent_id>:<slot>`).
     - Saat menekan **Simpan Nilai**, server memeriksa `expected_updated_at` terhadap `MAX(updated_at)` slot tersebut. Jika ada bentrok karena pendamping lain baru saja mengisi slot yang sama, UI menampilkan modal konfirmasi **"Slot ini baru saja diisi/diubah (Nilai saat ini: X). Tetap timpa?"** sebelum menulis ulang (`force_overwrite = true`).
- **Pengurangan Nilai / Penalti Pasukan (`contingent_penalties`):**
  - Di halaman detail penilaian pasukan (tab/bagian **Penalti**), panitia dapat menambah/menghapus butir pengurangan nilai pada level pasukan, berisi alasan dan jumlah poin pengurangan (`points > 0`).
- **Rumus Akumulasi & Peringkat Resmi:**
  - Per kategori juri pada satu pasukan: `category_total = SUM(score)` dari seluruh `jury_slot` (`1..jury_count`).
  - `gross_score` kontingen = `SUM(category_total)` seluruh kategori juri.
  - `total_penalty` kontingen = `SUM(points)` dari `contingent_penalties`.
  - `final_score` kontingen = `gross_score - total_penalty`.
  - **Papan Rekap & Juara (Terpisah SMP vs SMA):**
    - **Klasemen Juara Utama / Umum:** Diurutkan berdasarkan `final_score` tertinggi. Jika seri, *tie-breaker* default mengikuti urutan prioritas `jury_categories` (`sort_order` terkecil, misal PBB lalu Variasi & Formasi lalu Danton), dan ditandai jelas bila masih sama persis.
    - **Klasemen Juara Kategori:** Satu tab per kategori (misal *PBB Terbaik*, *Danton Terbaik*, *Variasi & Formasi Terbaik*, *Kostum Terbaik*), diurutkan berdasarkan `category_total` tertinggi untuk jenjang tersebut.
  - **Visibilitas:** Seluruh endpoint `/api/admin/scoring/*` dan tabel `jury_*` wajib memverifikasi sesi Admin dan tidak pernah diekspos ke endpoint publik.

### 4.3 Modul Voting Publik Hybrid (Mobile-First)
- **Pemisahan Jenjang pada Kategori Voting:**
  - Setiap entri pada `vote_categories` wajib terikat ke salah satu jenjang melalui `division IN ('SMP', 'SMA')` (misal saat setup event dibuat kategori *Pasukan Terfavorit SMP*, *Danton Terfavorit SMP*, *Pasukan Terfavorit SMA*, *Danton Terfavorit SMA*).
  - Halaman publik menampilkan pemilih tab **Jenjang (`SMP` / `SMA`)** lalu daftar **Kategori Voting** khusus jenjang tersebut dan hanya menampilkan kontingen pada jenjang yang sama.
  - Dengan pemisahan ini, 1 akun Google otomatis memiliki hak **1 suara gratis per kategori di masing-masing jenjang**.
- **Navigasi & Konten:**
  - Header sticky: logo/nama event, **Countdown Timer** menuju `voting_end_at` (atau status **BELUM DIBUKA** / **VOTING DITUTUP**), tombol login/akun Google, dan drawer/halaman **Riwayat & Bukti Pilih**.
  - Pencarian nama sekolah/nomor urut + urutan (*Nomor Urut* vs *Suara Terbanyak*; opsi *Suara Terbanyak* dinonaktifkan saat *Freeze Mode*).
  - Kartu Kontingen (`360px–430px`): foto pasukan (`4:3` / `1:1`), badge nomor urut (`#01`), badge jenjang (`SMP`/`SMA`), nama sekolah & pasukan, perolehan suara (tersembunyi saat `is_frozen = true`), dan tombol **VOTE**.
- **Alur Hybrid Voting (Modal / Bottom Sheet):**
  1. **Suara Gratis (1 Akun Google = 1 Suara per Kategori):**
     - Jika belum login, tampil tombol **"Masuk dengan Google (1 Suara Gratis)"**.
     - Jika sudah login dan belum memilih di kategori tersebut, 1 klik **"Kirim 1 Suara Gratis"** mencatat suara dan menampilkan **Bukti Pilih Digital**.
     - Jika sudah memakai suara gratis di kategori ini, tombol berubah menjadi **"Suara Gratis Sudah Terpakai ✓ — Tambah Suara via QRIS"**.
  2. **Beli Suara Tambahan (Paid Vote via QRIS):**
     - Tersedia untuk semua pengguna (login Google maupun tamu).
     - Pemilih memilih paket jumlah suara (`+1`, `+5`, `+10`, `+25` atau custom `1..100`), opsional mengisi **Nama & Pesan Dukungan**, melihat kalkulasi total Rupiah (`vote_quantity * vote_price`), lalu menekan **Bayar dengan QRIS**.
     - **Batas Waktu & Kedaluwarsa QRIS:** Sistem menolak pembuatan order QRIS baru jika waktu tersisa menuju `voting_end_at` kurang dari **2 menit** (`NOW() >= voting_end_at - INTERVAL '2 minutes'`). Untuk order yang dibuat sebelumnya, `expires_at` dipotong otomatis maksimal hingga waktu tutup (`LEAST(NOW() + INTERVAL '15 minutes', voting_end_at)`).
     - **Penanganan Pembayaran Terlambat (`LATE_PAID`):** Jika webhook sukses pembayaran baru diterima setelah `voting_end_at` lewat (atau saat `paid_vote_enabled = false`), suara **tidak** ditambahkan dan transaksi diubah ke status `'LATE_PAID'` agar muncul di daftar **Perlu Refund** pada Dashboard Admin & laporan ekspor.

### 4.4 Live Leaderboard Layar Panggung (1920x1080 / 16:9)
- Rute publik `/leaderboard/[slug]` tanpa navigasi admin:
  - **Header (12% tinggi):** Nama event, judul **Kategori & Jenjang (`SMP` / `SMA`)** yang sedang tampil (mendukung kontrol manual maupun *auto-rotate* setiap 15–20 detik antar kategori aktif), *Countdown Timer*, status `LIVE VOTING` / `HASIL DIBEKUKAN`, dan **QR Code** untuk scan dari tribun.
  - **Podium Top 3 (40% kiri):** Peringkat 2, 1 (lebih tinggi), dan 3 dengan foto, nomor urut, nama sekolah, animasi rolling counter suara, dan persentase.
  - **Daftar Peringkat 4–10 & Grafik Batang (60% kanan):** Progress bar proporsional, indikator perubahan peringkat (`▲`/`▼`), jumlah suara/persentase.
  - **Footer Ticker (8% bawah):** Saat normal, menampilkan dukungan/suara terbaru yang masuk secara real-time.
  - **Freeze Mode State (`is_frozen = true`):** Voting publik tetap aktif menerima suara, tetapi di layar publik & panggung jumlah suara, persentase, dan urutan peringkat diganti ikon gembok serta teks **"Perolehan Suara Dikunci Menjelang Pengumuman"**, dan ticker panggung diganti teks statis netral tanpa menyebut nama pasukan/suara masuk.
  - **Offline / Reconnecting Banner:** Pita peringatan kecil di pojok layar bila koneksi Realtime terputus sesaat tanpa menghapus klasemen terakhir yang sudah tampil.

### 4.5 Audit Log & Ekspor Berita Acara
- **Audit Log Admin:**
  - Mencatat aktivitas **Voting Publik** (`timestamp`, kategori, kontingen, sumber `free_google` / `paid_qris`, bobot suara, `ip_address`, `device_fingerprint`) serta transaksi `LATE_PAID`.
  - Mencatat aktivitas **Penilaian Juri & Penalti** (`timestamp`, akun admin penginput, kontingen, slot juri, rincian nilai sebelum → sesudah, atau penambahan/penghapusan penalti).
- **Ekspor Berita Acara:**
  - **Berita Acara Nilai Juri (PDF & XLSX):** Dipisah per jenjang (**SMP** dan **SMA**), berisi tabel matriks nilai per slot juri per kategori, penalti, nilai akhir, peringkat Juara Utama, peringkat Juara per Kategori, serta kolom tanda tangan ketua panitia & dewan juri.
  - **Rekapitulasi Voting Favorit & Transaksi (PDF & XLSX):** Per kategori voting (terpisah SMP & SMA), jumlah suara gratis vs berbayar, total suara sah, peringkat akhir, serta lampiran daftar transaksi `PAID` dan `LATE_PAID` (perlu refund).

---

## 5. Rancangan Skema Database (PostgreSQL / Supabase)

```mermaid
erDiagram
    events ||--o{ contingents : has
    events ||--o{ jury_categories : configures
    events ||--o{ vote_categories : configures
    contingents ||--o{ jury_scores : receives
    jury_categories ||--o{ jury_scores : categorizes
    contingents ||--o{ contingent_penalties : incurs
    vote_categories ||--o{ contingent_vote_totals : aggregates
    contingents ||--o{ contingent_vote_totals : totals
    vote_categories ||--o{ transactions : orders
    contingents ||--o{ transactions : targets
    transactions ||--o| votes : converts_to
    users ||--o{ votes : casts
    vote_categories ||--o{ votes : counts_in
    contingents ||--o{ votes : awarded_to
```

### Daftar Tabel Utama
1. **`admin_users`**: `user_id` (UUID, PK -> `auth.users.id`), `email` (TEXT, UNIQUE), `display_name` (TEXT), `created_at` (TIMESTAMPTZ).
2. **`events`**: `id` (UUID, PK), `slug` (TEXT, UNIQUE), `name` (TEXT), `is_active` (BOOLEAN), `voting_start_at` (TIMESTAMPTZ), `voting_end_at` (TIMESTAMPTZ), `is_frozen` (BOOLEAN, default `false`), `vote_price` (INTEGER, default `2000`), `free_vote_enabled` (BOOLEAN, default `true`), `paid_vote_enabled` (BOOLEAN, default `true`), `jury_count` (SMALLINT, CHECK `1..10`, default `4`), `jury_slot_labels` (JSONB), `is_jury_locked` (BOOLEAN, default `false`), `created_at` (TIMESTAMPTZ).
3. **`contingents`**: `id` (UUID, PK), `event_id` (UUID, FK), `division` (TEXT, CHECK `IN ('SMP', 'SMA')`), `display_number` (INTEGER), `school_name` (TEXT), `team_name` (TEXT, nullable), `origin_city` (TEXT, nullable), `photo_url` (TEXT, nullable), `UNIQUE (event_id, division, display_number)`.
4. **`jury_categories`**: `id` (UUID, PK), `event_id` (UUID, FK), `name` (TEXT), `min_score` (INTEGER, default `0`), `max_score` (INTEGER, default `100`), `sort_order` (INTEGER).
5. **`jury_scores`**: `id` (UUID, PK), `event_id` (UUID, FK), `contingent_id` (UUID, FK), `jury_category_id` (UUID, FK), `jury_slot` (SMALLINT, CHECK `>= 1`), `score` (INTEGER), `notes` (TEXT, nullable), `updated_by` (UUID, FK -> `admin_users.user_id`), `updated_at` (TIMESTAMPTZ), `UNIQUE (contingent_id, jury_category_id, jury_slot)`.
6. **`contingent_penalties`**: `id` (UUID, PK), `event_id` (UUID, FK), `contingent_id` (UUID, FK), `reason` (TEXT), `points` (INTEGER, CHECK `> 0`), `created_by` (UUID, FK -> `admin_users.user_id`), `created_at` (TIMESTAMPTZ).
7. **`vote_categories`**: `id` (UUID, PK), `event_id` (UUID, FK), `division` (TEXT, CHECK `IN ('SMP', 'SMA')`), `name` (TEXT), `sort_order` (INTEGER).
8. **`contingent_vote_totals`**: `contingent_id` (UUID, FK), `vote_category_id` (UUID, FK), `total_votes` (INTEGER, default `0`), `updated_at` (TIMESTAMPTZ), `PRIMARY KEY (contingent_id, vote_category_id)`.
9. **`users`**: `id` (UUID, PK -> `auth.users.id`), `email` (TEXT, UNIQUE), `full_name` (TEXT), `created_at` (TIMESTAMPTZ).
10. **`transactions`**: `id` (UUID, PK), `order_id` (TEXT, UNIQUE), `event_id` (UUID, FK), `vote_category_id` (UUID, FK), `contingent_id` (UUID, FK), `user_id` (UUID, FK, nullable), `voter_name` (TEXT, nullable), `support_message` (TEXT, nullable), `vote_quantity` (INTEGER, CHECK `> 0`), `amount` (INTEGER, CHECK `> 0`), `status` (TEXT, CHECK `IN ('PENDING', 'PAID', 'EXPIRED', 'FAILED', 'LATE_PAID')`), `qris_payload` (TEXT, nullable), `qris_url` (TEXT, nullable), `paid_at` (TIMESTAMPTZ, nullable), `expires_at` (TIMESTAMPTZ), `created_at` (TIMESTAMPTZ).
11. **`votes`**: `id` (UUID, PK), `event_id` (UUID, FK), `vote_category_id` (UUID, FK), `contingent_id` (UUID, FK), `user_id` (UUID, FK, nullable), `transaction_id` (UUID, FK, UNIQUE, nullable), `source` (TEXT, CHECK `IN ('free_google', 'paid_qris')`), `vote_weight` (INTEGER, default `1`), `ip_address` (INET, nullable), `device_fingerprint` (TEXT, nullable), `created_at` (TIMESTAMPTZ), dan partial unique index `UNIQUE (user_id, vote_category_id) WHERE source = 'free_google'`.
12. **`audit_logs`**: `id` (UUID, PK), `event_id` (UUID, FK), `actor_type` (TEXT: `'admin' | 'voter' | 'webhook'`), `actor_id` (TEXT, nullable), `action` (TEXT), `entity_type` (TEXT), `entity_id` (TEXT), `metadata` (JSONB), `ip_address` (INET, nullable), `created_at` (TIMESTAMPTZ).

---

## 6. Alur Data Kritis & Keamanan (Data Flow & Atomicity)

1. **RPC `cast_free_vote`:**
   - Memeriksa `events.free_vote_enabled = true`, `NOW() BETWEEN voting_start_at AND voting_end_at`, dan `contingent.division = vote_category.division` (tetap menerima suara saat `is_frozen = true`).
   - Menyisipkan ke `votes` (`source = 'free_google'`, `vote_weight = 1`) — duplikat langsung ditolak oleh `uniq_free_vote_per_user_category`.
   - Upsert `contingent_vote_totals` (`total_votes + 1`) dan mencatat `audit_logs` dalam satu transaksi ACID.
2. **Order QRIS & RPC `confirm_paid_vote`:**
   - Endpoint `/api/votes/qris/create`: menolak jika `paid_vote_enabled = false`, `NOW() < voting_start_at`, atau `NOW() >= voting_end_at - INTERVAL '2 minutes'`; memvalidasi `contingent.division = vote_category.division`; mengunci `expires_at = LEAST(NOW() + INTERVAL '15 minutes', voting_end_at)`.
   - Endpoint `/api/webhooks/qris`: memverifikasi signature kriptografi Midtrans/Xendit (HTTP 401/403 jika tidak valid).
   - RPC `confirm_paid_vote(p_order_id)`: `SELECT ... FOR UPDATE` pada `transactions`. Jika status bukan `'PENDING'`, keluar secara idempoten. Jika `NOW() > voting_end_at` atau `paid_vote_enabled = false`, ubah status menjadi `'LATE_PAID'` dan tulis `audit_logs` tanpa menambah suara. Jika masih sah, ubah status menjadi `'PAID'`, sisipkan `votes` (`source = 'paid_qris'`, `vote_weight = vote_quantity`), tambah `contingent_vote_totals`, dan catat `audit_logs`.
3. **RPC `save_jury_slot_scores`:**
   - Memeriksa sesi `admin_users` dan `events.is_jury_locked = false`.
   - Memastikan seluruh `jury_categories` milik event terisi lengkap (`all-or-nothing`) dan tiap nilai berada pada rentang `min_score..max_score`.
   - Memeriksa `expected_updated_at` terhadap `MAX(updated_at)` slot terkait (kecuali `force_overwrite = true`) agar tidak menimpa input pendamping lain secara diam-diam.
   - Menyimpan ke `jury_scores` dan mencatat selisih nilai sebelum → sesudah ke `audit_logs`.
4. **Row Level Security (RLS) Supabase:**
   - Tabel `jury_scores`, `contingent_penalties`, `audit_logs`, dan `admin_users` **tidak memiliki policy SELECT publik**.
   - Data publik hanya membaca `events`, `contingents`, `vote_categories`, dan `contingent_vote_totals` (saat `is_frozen = true`, endpoint/view publik menyamarkan `total_votes` menjadi `null`).

---

## 7. Yang Diserahkan kepada Builder (Implementation Details)
- Pemilihan library komponen UI (Tailwind CSS + shadcn/ui atau komponen custom mobile-first) serta library QR code renderer di browser.
- Pemilihan library ekspor PDF (`jspdf` + `jspdf-autotable` atau `@react-pdf/renderer`) dan Excel (`exceljs` / `xlsx`) yang kompatibel dengan runtime Next.js.
- Detail struktur direktori Next.js, konfigurasi `.env.example`, migrasi SQL Supabase lengkap dengan RLS & RPC, serta skrip seed data lomba untuk pengujian lokal.

---

## 8. Metrik Keberhasilan
- **Zero Downtime & Ketahanan Beban:** Stabil melayani 1.000–5.000 pengguna publik bersamaan dan pembaruan *Live Leaderboard* tanpa bottleneck query agregasi.
- **Kecepatan Input Juri:** Pendamping/admin dapat mengisi seluruh skor kategori untuk 1 slot juri dalam **< 15 detik** di layar HP tanpa salah timpa.
- **Akurasi 100%:** Total skor juri per pasukan, pengurangan penalti, jumlah suara gratis/berbayar di `votes`, nominal `transactions` `PAID` & `LATE_PAID`, serta angka di berita acara ekspor cocok 100% tanpa selisih.
