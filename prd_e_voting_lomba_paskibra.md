# Product Requirements Document (PRD)
**Nama Produk:** E-Voting Lomba Paskibra (Web App)  
**Versi Dokumen:** 1.0  
**Target Pengguna:** Panitia Lomba, Penonton/Supporter, Peserta (Kontingen), dan Operator Layar Panggung  

---

## 1. Latar Belakang & Tujuan
Dalam perlombaan Paskibra (LKBB), selain penilaian objektif dari dewan juri, panitia sering kali mengadakan kategori penghargaan **Terfavorit** yang ditentukan oleh dukungan penonton (seperti *Pasukan Terfavorit*, *Danton Terfavorit*, atau *Kostum Terfavorit*). Proses manual (seperti perhitungan *likes* di media sosial atau kupon fisik) rawan kecurangan (*bot*), lambat direkapitulasi, dan sulit dimonetisasi secara transparan.

### Tujuan Produk
* Menyediakan platform voting berbasis web yang cepat, responsif (*mobile-first*), dan mudah diakses melalui pemindaian QR Code di lokasi lomba maupun tautan daring.
* Menjamin integritas suara dengan sistem pencegahan kecurangan (*anti-fraud*).
* Menyediakan dasbor pemantauan perolehan suara secara *real-time* untuk panitia dan layar tampilan panggung (*live leaderboard*).

---

## 2. Persona Pengguna
1. **Super Admin / Panitia Inti:** Mengatur jadwal buka/tutup voting, mengelola data peserta/kontingen, mengaktifkan *Freeze Mode*, memantau log transaksi/suara, dan mengunduh laporan hasil akhir.
2. **Pemilih (Penonton / Supporter):** Mengakses web lewat ponsel, memilih kategori dan kontingen favorit, melakukan verifikasi (atau pembayaran jika sistem *paid-vote*), lalu mengirimkan suara.
3. **Operator Layar / MC:** Menampilkan halaman *Live Leaderboard* ke layar proyektor/LED panggung untuk membangun antusiasme penonton menjelang pengumuman pemenang.

---

## 3. Fitur Utama & Spesifikasi Fungsional

### A. Sisi Pemilih (Public Web)
* **Halaman Utama & Daftar Kategori:** Menampilkan informasi acara, hitung mundur (*countdown*) penutupan voting, dan tab kategori (misal: *Pasukan Terfavorit*, *Danton Terfavorit*, *Variasi & Formasi Terfavorit*).
* **Kartu Profil Peserta (Kontingen):** Menampilkan nomor urut tampil, nama sekolah/satuan, asal daerah, foto pasukan, serta tombol **"Pilih / Vote"**.
* **Pencarian & Filter Cepat:** Memudahkan pemilih mencari nama sekolah atau nomor urut tampil.
* **Alur Autentikasi / Anti-Spam:**
  * *Opsi 1 (Gratis - 1 Akun 1 Suara):* Login menggunakan Google OAuth atau verifikasi OTP WhatsApp/Email untuk mencegah pembuatan akun massal.
  * *Opsi 2 (Berbayar / Paid Vote - Opsional untuk fundraising panitia):* Pemilih dapat membeli paket suara (misal: 1 suara = Rp2.000) yang terintegrasi dengan *Payment Gateway* (QRIS, e-Wallet). Suara otomatis masuk setelah pembayaran terkonfirmasi (*webhook*).
* **Bukti Pilih (Digital Receipt):** Tampilan konfirmasi setelah suara berhasil direkam beserta waktu pencatatan.

### B. Sisi Panitia (Admin Dashboard)
* **Manajemen Event & Jadwal:** Mengatur waktu mulai dan berakhirnya sesi voting secara otomatis (*auto-close* saat waktu habis).
* **CRUD Data Peserta & Kategori:** Menambah, mengubah, atau menghapus data kontingen beserta unggahan foto dan nomor urut.
* **Kontrol Visibilitas Hasil (Freeze Mode):** Fitur untuk membekukan tampilan persentase/jumlah suara di halaman publik pada jam-jam terakhir (misal 2 jam sebelum pengumuman) agar hasil akhir tetap mengejutkan saat pengumuman pemenang.
* **Audit Log & Deteksi Anomali:** Melihat riwayat suara masuk lengkap dengan *timestamp*, alamat IP, dan *device fingerprint* untuk mendeteksi aktivitas mencurigakan.
* **Ekspor Laporan:** Mengunduh rekapitulasi akhir dalam format PDF/Excel yang sah untuk berita acara.

### C. Live Leaderboard (Tampilan Panggung)
* Tampilan layar penuh (*full-screen mode*) beresolusi tinggi dengan grafik batang dinamis yang bergerak otomatis saat suara masuk tanpa perlu *refresh* halaman.

---

## 4. Persyaratan Non-Fungsional (Teknis)
* **Performa & Skalabilitas:** Mampu menangani lonjakan trafik tinggi secara bersamaan (*concurrent users*), terutama saat masa istirahat lomba atau menjelang penutupan voting (target minimal 1.000–5.000 pengguna aktif bersamaan).
* **Desain Mobile-First:** Lebih dari 90% penonton akan mengakses lewat ponsel; antarmuka harus ringan, tombol besar, dan waktu muat (*load time*) di bawah 2 detik pada jaringan 4G.
* **Keamanan:**
  * Perlindungan *Rate Limiting* pada API voting untuk mencegah serangan *brute-force* atau skrip otomatis.
  * Validasi sisi server (*server-side validation*) untuk memastikan status voting masih terbuka sebelum menerima suara.

---

## 5. Alur Pengguna (User Flow Singkat)
1. Penonton memindai QR Code di *banner* lokasi lomba -> terbuka halaman web event.
2. Penonton memilih kategori (misal: *Pasukan Terfavorit*) dan mencari nama sekolah.
3. Penonton menekan tombol **Vote**.
4. Sistem meminta verifikasi (Login Google / OTP / Pembayaran QRIS).
5. Sistem memvalidasi kelayakan pemilih -> menyimpan suara ke *database* -> menampilkan notifikasi **"Suara Berhasil Direkam"**.

---

## 6. Perbandingan Teknis: Voting Gratis vs. Voting Berbayar (QRIS)

| Aspek Teknis | Opsi A: Gratis (1 Akun 1 Suara) | Opsi B: Berbayar (Paid Vote / QRIS) |
| :--- | :--- | :--- |
| **Mekanisme Validasi** | Autentikasi identitas (*Google OAuth* atau *OTP WhatsApp*). | Transaksi finansial (*Payment Gateway* seperti Midtrans / Xendit). |
| **Titik Kritis (Bottleneck)** | **Database Write Lock:** Ribuan pengguna menekan tombol *Vote* bersamaan dan berebut menulis ke tabel `votes`. | **Webhook Reliability:** Keterlambatan atau kegagalan notifikasi dari *payment gateway* saat status pembayaran berubah menjadi `PAID`. |
| **Pencegahan Kecurangan** | Menggunakan `UNIQUE CONSTRAINT` di level database (`user_id` + `category_id`) serta pembatasan *rate limit* per IP. | Menggunakan *Idempotency Key* dan verifikasi *Signature Key* pada *endpoint webhook* agar satu pembayaran tidak masuk dua kali. |
| **Biaya Operasional** | Biaya OTP WhatsApp (sekitar Rp300–Rp500/pesan) jika memakai OTP. Google OAuth **gratis**. | Biaya MDR QRIS (sekitar **0,7%** per transaksi), dibebankan ke pembeli atau dipotong dari pendapatan panitia. |
| **Dampak ke Panitia** | Partisipasi penonton sangat tinggi karena tidak ada hambatan biaya. | Menjadi sumber pemasukan (*fundraising*) yang signifikan untuk menutup biaya operasional acara. |

> **Rekomendasi Arsitektur:** Gunakan **Opsi B (Paid Vote QRIS)** jika target utama panitia adalah pencarian dana acara, atau gunakan **Hybrid** (1 suara gratis via Login Google + opsi beli paket suara tambahan via QRIS) untuk memaksimalkan partisipasi sekaligus pendapatan.

---

## 7. Rancangan Skema Database (Relasional / PostgreSQL)

### A. Tabel `events`
Menyimpan konfigurasi perlombaan dan kontrol jadwal.
* `id` (UUID, Primary Key)
* `name` (VARCHAR) — Contoh: *"LKBB Garuda Nusantara 2026"*
* `voting_start_at` (TIMESTAMP) — Waktu buka voting
* `voting_end_at` (TIMESTAMP) — Waktu tutup otomatis
* `is_frozen` (BOOLEAN, default: `false`) — Jika `true`, menyembunyikan angka suara di layar publik (*Freeze Mode*)
* `vote_price` (INTEGER, default: `0`) — `0` jika gratis, atau nominal harga per 1 suara (misal: `2000`)

### B. Tabel `categories`
Menyimpan kategori penghargaan favorit.
* `id` (UUID, Primary Key)
* `event_id` (UUID, Foreign Key -> `events.id`)
* `name` (VARCHAR) — Contoh: *"Pasukan Terfavorit"*, *"Danton Terfavorit"*
* `max_free_votes_per_user` (INTEGER, default: `1`)

### C. Tabel `contingents` (Peserta Lomba)
Menyimpan profil sekolah/satuan yang berlomba.
* `id` (UUID, Primary Key)
* `event_id` (UUID, Foreign Key -> `events.id`)
* `display_number` (INTEGER) — Nomor urut tampil
* `school_name` (VARCHAR) — Nama sekolah / satuan
* `team_name` (VARCHAR) — Nama pasukan (opsional)
* `photo_url` (TEXT) — Tautan foto pasukan di Object Storage (S3/Cloudflare R2)
* `total_votes_cache` (INTEGER, default: `0`) — Kolom *denormalisasi* agar pembacaan *leaderboard* super cepat

### D. Tabel `users` (Pemilih)
Menyimpan data pemilih yang terautentikasi (wajib untuk mode Gratis, opsional/guest untuk mode Berbayar).
* `id` (UUID, Primary Key)
* `email` (VARCHAR, Unique, Nullable) — Dari Google OAuth
* `phone_number` (VARCHAR, Unique, Nullable) — Dari OTP WhatsApp
* `auth_provider` (ENUM: `'google'`, `'whatsapp'`, `'guest'`)
* `created_at` (TIMESTAMP)

### E. Tabel `transactions` (Khusus Mode Berbayar / QRIS)
Mencatat status pembayaran sebelum dikonversi menjadi suara sah.
* `id` (UUID, Primary Key)
* `order_id` (VARCHAR, Unique) — ID unik yang dikirim ke Payment Gateway (misal: `VOTE-2026-88192`)
* `contingent_id` (UUID, Foreign Key -> `contingents.id`)
* `category_id` (UUID, Foreign Key -> `categories.id`)
* `voter_name` (VARCHAR, Nullable) — Nama pendukung (opsional untuk ditampilkan di *running text*)
* `vote_quantity` (INTEGER) — Jumlah suara yang dibeli (misal: 5 suara)
* `amount` (INTEGER) — Total nominal Rupiah (misal: `10000`)
* `status` (ENUM: `'PENDING'`, `'PAID'`, `'EXPIRED'`, `'FAILED'`)
* `qris_url` (TEXT) — URL gambar QRIS atau string payload QR
* `paid_at` (TIMESTAMP, Nullable)
* `created_at` (TIMESTAMP)

### F. Tabel `votes` (Buku Besar Suara Sah)
Tabel utama pencatatan seluruh suara yang masuk.
* `id` (UUID, Primary Key)
* `category_id` (UUID, Foreign Key -> `categories.id`)
* `contingent_id` (UUID, Foreign Key -> `contingents.id`)
* `user_id` (UUID, Foreign Key -> `users.id`, Nullable)
* `transaction_id` (UUID, Foreign Key -> `transactions.id`, Unique, Nullable)
* `vote_weight` (INTEGER, default: `1`) — Bernilai `1` untuk gratis, atau sesuai `vote_quantity` untuk berbayar
* `ip_address` (INET) — Untuk audit keamanan
* `created_at` (TIMESTAMP)
* **Constraint Khusus Mode Gratis:** `UNIQUE (user_id, category_id)` untuk mencegah satu akun memilih dua kali di kategori yang sama.

---

## 8. Alur Data & Pemrosesan (Data Flow)

### Alur 1: Pencatatan Suara Gratis (Google OAuth / OTP)
1. **Validasi Waktu:** Backend memeriksa apakah `NOW()` berada di antara `voting_start_at` dan `voting_end_at`.
2. **Transaksi Database (ACID):**
   * Sistem menyisipkan baris baru ke tabel `votes`. Jika `user_id` sudah pernah memilih di `category_id` tersebut, database langsung menolak (*Unique Violation*).
   * Dalam transaksi yang sama, sistem menjalankan `UPDATE contingents SET total_votes_cache = total_votes_cache + 1 WHERE id = :contingent_id`.
3. **Pembaruan Real-Time:** Backend mengirim sinyal ke **Redis Pub/Sub** atau **WebSocket** agar layar *Live Leaderboard* langsung memperbarui grafik tanpa *query* ulang seluruh tabel `votes`.

### Alur 2: Pencatatan Suara Berbayar (Integrasi QRIS)
1. **Inisiasi Pembayaran:** Pemilih memilih kontingen, menentukan jumlah suara (misal: 10 suara = Rp20.000), lalu menekan **Bayar dengan QRIS**.
2. **Pembuatan Order:** Backend membuat baris di tabel `transactions` dengan status `PENDING`, lalu memanggil API Payment Gateway untuk mendapatkan string/gambar QRIS.
3. **Pembayaran oleh Pemilih:** Pemilih memindai QRIS menggunakan aplikasi e-Wallet atau Mobile Banking.
4. **Eksekusi Webhook (Krusial):**
   * Payment Gateway mengirim *HTTP POST Webhook* ke server saat dana masuk.
   * Server memverifikasi *Signature Key* dari Payment Gateway untuk memastikan notifikasi asli.
   * Server memeriksa apakah `status` transaksi masih `PENDING` (mencegah duplikasi jika *webhook* terkirim dua kali).
   * Server mengubah `status` menjadi `PAID`, menyisipkan data ke tabel `votes` dengan `vote_weight = 10`, dan menambah `total_votes_cache` sebanyak `10`.

---

## 9. Rekomendasi Tech Stack
* **Frontend:** Next.js (React) atau Nuxt (Vue) — Mendukung rendering cepat di perangkat seluler (*mobile-first*).
* **Backend API:** Node.js (Fastify/NestJS) atau Go (Fiber) — Efisien menangani ribuan koneksi bersamaan (*concurrent requests*).
* **Database Utama:** PostgreSQL — Kuat dalam menjaga integritas transaksi (*ACID compliance*) dan mencegah selisih perhitungan suara.
* **Cache & Real-Time:** Redis + WebSockets (Socket.io / Pusher / Supabase Realtime) — Menahan beban pembacaan *leaderboard* agar database utama tidak terbebani saat ribuan penonton memantau hasil bersamaan.

---

## 10. Wireframe Struktur Komponen UI

### A. Halaman Voting Mobile (Viewport: 360px–430px)
1. **Header & Status Bar (Sticky Top):**
   * Baris atas: Logo acara di kiri, ikon **"Riwayat / Bukti Pilih"** di kanan.
   * Banner info: Judul acara dan *Countdown Timer* kontras tinggi (`Sisa Waktu: 02 : 14 : 35` atau lencana merah **"VOTING DITUTUP"**).
2. **Navigasi Kategori & Pencarian (Sticky Sub-Header):**
   * *Horizontal Scrollable Tabs* untuk daftar kategori.
   * *Search & Filter Bar* untuk pencarian nama sekolah/nomor urut serta tombol urutkan (**Nomor Urut** vs **Suara Terbanyak**).
3. **Daftar Kartu Kontingen (1 Kolom Kartu Horizontal):**
   * Kiri: Foto pasukan rasio `4:3` atau `1:1` dengan *Badge Nomor Urut* (`#01`).
   * Tengah: Nama sekolah/satuan, nama pasukan/asal kota, serta indikator perolehan suara (tersembunyi saat *Freeze Mode*).
   * Kanan/Bawah: Tombol aksi **"VOTE"** (atau status **"SUDAH DIPILIH ✓"** jika sudah memilih pada mode gratis).
4. **Modal / Bottom Sheet Konfirmasi & Pembayaran:**
   * Ringkasan pilihan kontingen & kategori.
   * Kontrol jumlah suara (*Quick Chips*: `+1`, `+5`, `+10`, `+25`), input opsional *"Nama / Pesan Dukungan"*, dan kalkulasi total rupiah (mode berbayar).
   * Tombol eksekusi (**"Lanjutkan dengan Google"** / **"Bayar via QRIS"**) beserta tampilan kode QR dinamis dan status otomatis.

### B. Layar Live Leaderboard Panggung (Viewport: 1920x1080 / 16:9)
1. **Header Utama (Top 12% Layar):**
   * Kiri: Logo acara & judul kategori aktif (mendukung *auto-rotate* antar kategori setiap 15–20 detik).
   * Tengah: *Countdown Timer* besar dengan indikator status (`LIVE VOTING` atau `HASIL DIBEKUKAN`).
   * Kanan: Kotak QR Code besar (*Scan to Vote*) untuk penonton di tribun.
2. **Area Podium Top 3 (Left 40% Layar):**
   * Susunan podium visual peringkat 2 (kiri), peringkat 1 (tengah lebih tinggi), dan peringkat 3 (kanan) lengkap dengan foto pasukan, nomor urut, nama sekolah, animasi *rolling counter* suara, dan persentase.
3. **Daftar Peringkat 4–10 & Grafik Batang (Right 60% Layar):**
   * Baris horizontal berisi angka peringkat, indikator naik/turun (`▲` / `▼`), nomor urut, nama sekolah, *progress bar* proporsional, dan jumlah suara/persentase.
4. **Footer Ticker / Running Text (Bottom 8% Layar):**
   * Teks berjalan *real-time* yang menampilkan suara dan pesan dukungan terbaru yang masuk.

### C. Keadaan Khusus (UI States)
* **Freeze Mode State:** Pada 1–2 jam terakhir menjelang pengumuman, jumlah suara dan peringkat diganti ikon gembok dan teks **"Perolehan Suara Dikunci Menjelang Pengumuman"**, sementara tombol *Vote* tetap aktif hingga waktu habis.
* **Offline / Reconnecting Banner:** Pita peringatan kecil di pojok layar panggung jika koneksi internet terputus sesaat tanpa menghapus data klasemen terakhir.

---

## 11. Metrik Keberhasilan (Success Metrics)
* **Zero Downtime:** Sistem tetap stabil selama hari pelaksanaan lomba tanpa gangguan server tumbang.
* **Tingkat Konversi Pemilih:** Minimal 85% pengunjung yang menekan tombol *Vote* berhasil menyelesaikan proses hingga suara tercatat.
* **Akurasi Data:** 100% kecocokan antara jumlah suara di *database*, log verifikasi/pembayaran, dan hasil akhir.