# Garuda Arena LKBB: E-Voting Publik Hybrid & Penilaian Juri Paskibra

Aplikasi web **Next.js 15 (App Router)** untuk pemungutan suara publik hybrid (1x suara gratis via Google OAuth + dukungan suara berbayar Midtrans QRIS), layar klasemen panggung 16:9 real-time, serta sistem rekapitulasi penilaian dewan juri internal untuk **Lomba Keterampilan Baris-Berbaris (LKBB) Paskibra** dengan pemisahan ketat jenjang **SMP** dan **SMA**.

---

## Fitur Utama

- **Portal Event Publik (`/`)**: Menampilkan daftar event aktif, hitung mundur sesi voting, kode QR akses cepat tribun, serta tombol pindah mode terang dan gelap.
- **E-Voting Publik Hybrid (`/e/[slug]`)**:
  - **1x Suara Gratis per Kategori** melalui autentikasi Google OAuth (divalidasi atomik di database agar bebas duplikasi).
  - **Dukungan Suara Berbayar Midtrans QRIS** dengan paket cepat (`+1`, `+5`, `+10`, `+25`) atau jumlah kustom (`1-100`), pesan dukungan panggung, polling status otomatis, dan batas aman cutoff pembuatan QRIS 2 menit sebelum voting berakhir.
  - **Pas Bukti Pilih Digital** untuk melihat riwayat suara terverifikasi dan kode transaksi QRIS.
  - **Freeze Mode** untuk menyembunyikan angka suara sementara menjelang pengumuman tanpa menghentikan pemungutan suara.
- **Layar Klasemen Panggung 16:9 (`/leaderboard/[slug]`)**: Tampilan proyektor/LED dengan podium Top 3, rotasi kategori otomatis yang bisa dijeda, sorotan MC, ticker pesan dukungan penonton, dan pembaruan real-time melalui Supabase Realtime.
- **Ruang Kendali Panitia & Meja Juri (`/admin/*`)**:
  - Kontrol status event, jadwal voting, harga per suara, toggle suara gratis/QRIS, Freeze Mode, dan penguncian skor juri (`/admin`).
  - Manajemen kontingen SMP & SMA beserta unggahan foto ke Supabase Storage (`contingent-photos`).
  - Form penilaian Juri 1 sampai Juri 4 yang nyaman di ponsel dengan pengurangan penalti dan deteksi konflik revisi (`/admin/scoring`).
  - Log audit riwayat perubahan nilai (`/admin/audit`) serta ekspor Berita Acara resmi dalam format **PDF** dan **Excel (`.xlsx`)**.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript
- **Styling & UI**: Tailwind CSS v4, CSS Design Tokens (`Unbounded` + `Plus Jakarta Sans`), Lucide Icons, `qrcode.react`
- **Database, Auth & Realtime**: Supabase (PostgreSQL, Row Level Security, RPC, Auth, Realtime, Storage)
- **Pembayaran**: Midtrans Core API (QRIS)
- **Validasi & Ekspor**: Zod, jsPDF + `jspdf-autotable`, ExcelJS
- **Pengujian**: Vitest, Testing Library (`jsdom`)

---

## Struktur Folder

```text
e-voting/
├── docs/
│   └── prd-e-voting-lomba-paskibra.md   # Dokumen PRD & spesifikasi sistem
├── public/
│   └── images/
│       └── brand-logo.jpg               # Aset logo brand utama (#014AAD)
├── src/
│   ├── app/                             # Next.js App Router (halaman & API route)
│   │   ├── admin/                       # /admin, /admin/login, /admin/scoring, /admin/audit
│   │   ├── api/                         # Endpoint REST (admin, events, votes, webhooks)
│   │   ├── auth/callback/               # Callback Google OAuth Supabase
│   │   ├── e/[slug]/                    # Halaman voting suporter publik
│   │   ├── leaderboard/[slug]/          # Layar klasemen panggung 16:9
│   │   ├── layout.tsx                   # Root layout, Google Fonts, inisialisasi tema
│   │   ├── not-found.tsx                # Halaman 404 kustom
│   │   └── page.tsx                     # Halaman beranda portal event
│   ├── components/
│   │   ├── admin/                       # Panel panitia, login admin, audit, & scoring/
│   │   ├── home/                        # Komponen hero beranda (HomeLiveHero)
│   │   ├── leaderboard/                 # Layar klasemen panggung 16:9
│   │   ├── ui/                          # Primitif UI (BrandLogo, ThemeToggle, SpotlightCard, dll.)
│   │   └── voting/                      # Klien voting publik, bottom sheet QRIS, bukti pilih
│   ├── lib/
│   │   ├── auth/                        # Guard akses panitia & sanitasi redirect
│   │   ├── export/                      # Generator Berita Acara PDF & Excel (.xlsx)
│   │   ├── payments/                    # Integrasi & adapter Midtrans QRIS
│   │   ├── supabase/                    # Klien Supabase (browser, server, service-role admin)
│   │   └── *.ts                         # Validasi Zod, perhitungan skor, voting, rate limit
│   ├── styles/
│   │   ├── tokens.css                   # Token warna (#014AAD), tipografi, radius, dark mode
│   │   ├── base.css                     # Reset semantik, fokus keyboard, reduced motion
│   │   └── globals.css                  # Entry Tailwind CSS v4 & kelas komponen inti
│   ├── types/
│   │   └── domain.ts                    # Tipe domain TypeScript (Event, Contingent, Score, dll.)
│   └── middleware.ts                    # Penyegaran sesi & proteksi rute /admin
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql      # Skema tabel, indeks, & kebijakan RLS
│   │   ├── 0002_rpc_functions.sql       # Fungsi RPC atomik voting, transaksi, & skor juri
│   │   └── 0003_admin_event_sync_rpc.sql # Sinkronisasi konfigurasi event panitia
│   └── seed.sql                         # Data awal contoh (event lkbb-garuda-2026)
├── tests/
│   ├── api/                             # Tes integrasi route handler API
│   ├── components/                      # Tes interaksi komponen React (jsdom)
│   └── lib/                             # Tes unit domain voting, scoring, ekspor, validasi
├── components.json                      # Konfigurasi shadcn & registry @react-bits
├── DESIGN.md                            # Dokumentasi sistem desain & arah visual
├── next.config.ts                       # Konfigurasi Next.js (image remote & distDir)
├── vitest.config.ts                     # Konfigurasi Vitest
└── .env.example                         # Contoh variabel lingkungan
```

---

## Panduan Setup Lokal

### 1. Prasyarat

- Node.js 20+ dan npm
- Proyek Supabase aktif (PostgreSQL, Auth, Storage, Realtime)
- Akun Midtrans Sandbox/Production (opsional bila hanya menguji suara gratis dan penilaian juri)

### 2. Instalasi Dependensi

```bash
npm install
```

### 3. Konfigurasi Variabel Lingkungan

Salin `.env.example` menjadi `.env.local` lalu isi nilainya:

```bash
cp .env.example .env.local
```

| Variabel | Wajib | Keterangan |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Ya | URL proyek Supabase (`https://<project-id>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Ya | Publishable / anon key Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | Service role key (hanya digunakan di sisi server) |
| `MIDTRANS_SERVER_KEY` | Opsional* | Server key Midtrans Core API (*wajib untuk QRIS berbayar) |
| `MIDTRANS_CLIENT_KEY` | Opsional* | Client key Midtrans |
| `MIDTRANS_IS_PRODUCTION` | Opsional | `false` untuk Sandbox, `true` untuk Production |
| `NEXT_PUBLIC_APP_URL` | Ya | URL aplikasi lokal/produksi (contoh: `http://localhost:3000`) |

### 4. Setup Database & Storage Supabase

1. Jalankan seluruh file migrasi secara berurutan di **Supabase SQL Editor** atau Supabase CLI:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rpc_functions.sql`
   - `supabase/migrations/0003_admin_event_sync_rpc.sql`
2. (Opsional) Jalankan `supabase/seed.sql` untuk memasukkan event contoh (`lkbb-garuda-2026`).
3. Buat bucket Storage publik bernama `contingent-photos` untuk foto kontingen.
4. Daftarkan akun panitia yang telah dibuat di Supabase Auth ke tabel `public.admin_users`:

```sql
insert into public.admin_users (user_id, email, full_name, role)
values ('<AUTH_USER_UUID>', 'admin@domain.com', 'Panitia Utama', 'superadmin')
on conflict (user_id) do nothing;
```

### 5. Konfigurasi Google OAuth & Webhook Midtrans

- **Google OAuth (Suara Gratis)**: Aktifkan provider Google di Supabase Authentication dan tambahkan Redirect URL:
  - `http://localhost:3000/auth/callback` (lokal)
  - `https://<domain-produksi>/auth/callback` (produksi)
- **Midtrans Webhook (QRIS)**: Arahkan Payment Notification URL di dashboard Midtrans ke:
  - `https://<domain-produksi>/api/webhooks/qris`

### 6. Menjalankan Aplikasi

```bash
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser.

---

## Rute Halaman & API

### Halaman Utama

| Rute | Akses | Deskripsi |
| :--- | :--- | :--- |
| `/` | Publik | Portal daftar event aktif, QR cepat tribun, dan ringkasan peran |
| `/e/[slug]` | Publik | Halaman voting kontingen jenjang SMP & SMA (Google + QRIS) |
| `/leaderboard/[slug]` | Publik | Layar klasemen panggung 16:9 dengan podium Top 3 dan ticker |
| `/admin/login` | Panitia | Halaman masuk panitia dan dewan juri |
| `/admin` | Panitia | Dasbor kendali event, jadwal voting, Freeze Mode, dan kontingen |
| `/admin/scoring` | Panitia | Meja input nilai Juri 1-4, penalti, dan peringkat juri |
| `/admin/audit` | Panitia | Log audit perubahan nilai dan unduhan Berita Acara PDF/Excel |

### Endpoint API

- **Publik & Voting**:
  - `GET /api/events/[slug]/leaderboard`
  - `POST /api/votes/free`
  - `POST /api/votes/qris/create`
  - `GET /api/votes/qris/[orderId]`
  - `GET /api/votes/receipts`
  - `POST /api/webhooks/qris`
- **Admin & Penilaian Juri (Memerlukan Sesi `admin_users`)**:
  - `GET / POST /api/admin/events`, `PATCH / DELETE /api/admin/events/[id]`
  - `GET / POST /api/admin/contingents`, `PATCH / DELETE /api/admin/contingents/[id]`
  - `POST /api/admin/upload`
  - `GET / POST /api/admin/scoring`
  - `POST / DELETE /api/admin/penalties`
  - `GET /api/admin/audit`
  - `GET /api/admin/export` (`format=pdf|xlsx`)

---

## Perintah Pengembangan

```bash
npm run dev        # Jalankan server development Next.js
npm run build      # Build produksi (mendukung env NEXT_DIST_DIR untuk build terisolasi)
npm run start      # Jalankan server produksi
npm run typecheck  # Pemeriksaan tipe TypeScript (tsc --noEmit)
npm run lint       # Pemeriksaan ESLint Next.js
npm test           # Jalankan seluruh suite pengujian Vitest
```

---

## Dokumentasi Tambahan

- [PRD & Spesifikasi Sistem](docs/prd-e-voting-lomba-paskibra.md)
- [Sistem Desain Garuda Cobalt Burst](DESIGN.md)
