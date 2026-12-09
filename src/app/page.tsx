import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  MonitorPlay,
  QrCode,
  ShieldCheck,
  Vote,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ScrollReveal } from '@/components/ui/ScrollReveal';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { HomeLiveHero } from '@/components/voting/HomeLiveHero';
import { fetchActivePublicEvents } from '@/lib/public-event-data';
import { computeVotingCountdown, formatRupiah } from '@/lib/voting-display';

export const dynamic = 'force-dynamic';

function formatScheduleLabel(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default async function HomePage() {
  const events = await fetchActivePublicEvents();
  const nowMs = Date.now();
  const featuredEvent = events[0] ?? null;

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      {/* Sticky Scorebug Navbar (single glassmorphism surface, R-10) */}
      <header className="scorebug-hud sticky top-0 z-[200]">
        <div className="container flex flex-wrap items-center justify-between gap-3 py-3">
          <Link
            href="/"
            className="group inline-flex min-h-[44px] items-center gap-3 rounded-[10px] pr-2 text-ink transition-opacity hover:opacity-90"
          >
            <span className="flex h-10 w-11 shrink-0 items-center justify-center rounded-[10px] border border-rule bg-white text-[#014AAD] shadow-xs transition-transform duration-[160ms] group-hover:scale-[1.03]">
              <BrandLogo className="h-6 w-auto" />
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] font-bold tracking-wide text-muted">
                E-Voting &amp; Klasemen Resmi LKBB
              </span>
              <span className="font-chunky block truncate text-base font-extrabold tracking-tight text-ink sm:text-lg">
                Garuda Arena
              </span>
            </span>
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="flex flex-wrap items-center gap-1.5 sm:gap-2.5"
          >
            {events.length > 0 ? (
              <a
                href="#arena-events"
                className="inline-flex min-h-[44px] items-center rounded-[10px] px-3 text-sm font-bold text-ink-2 transition-colors duration-[160ms] hover:bg-paper-2 hover:text-accent active:translate-y-[1px]"
              >
                Event Aktif
              </a>
            ) : null}
            <a
              href="#peran-akses"
              className="inline-flex min-h-[44px] items-center rounded-[10px] px-3 text-sm font-bold text-ink-2 transition-colors duration-[160ms] hover:bg-paper-2 hover:text-accent active:translate-y-[1px]"
            >
              Alur &amp; Akses
            </a>
            <ThemeToggle compact />
            <Link href="/admin/scoring" className="btn btn--primary">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Panel Panitia</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {featuredEvent ? (
          <HomeLiveHero featuredEvent={featuredEvent} />
        ) : (
          <section className="arena-hero border-b border-[#60A5FA]/20">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 -right-16 select-none text-[#7DD3FC] opacity-[0.11]"
            >
              <BrandLogo className="h-[320px] w-auto" />
            </div>
            <div className="container relative z-10 py-14 md:py-20">
              <div className="max-w-2xl space-y-5">
                <span className="inline-flex items-center gap-2 rounded-[7px] border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold text-[#BAE6FD]">
                  Portal E-Voting &amp; Penilaian Juri Lomba Paskibra
                </span>
                <h1 className="text-3xl font-black tracking-[-0.025em] text-white sm:text-5xl">
                  Garuda Arena LKBB
                </h1>
                <p className="text-base leading-relaxed text-blue-100 sm:text-lg">
                  Sistem pemungutan suara tribun kategori SMP &amp; SMA, layar klasemen
                  panggung 16:9 real-time, serta rekap nilai meja juri terpadu.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Section 1: Active Tournament Board */}
        <section
          id="arena-events"
          aria-labelledby="active-events-heading"
          className="container py-14 md:py-20"
        >
          <ScrollReveal>
            <div className="flex flex-col items-start justify-between gap-4 border-b border-rule pb-6 md:flex-row md:items-end">
              <div className="space-y-1.5">
                <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide text-accent">
                  <BrandLogo className="h-3.5 w-auto" />
                  <span>Papan Jadwal Kompetisi</span>
                </p>
                <h2
                  id="active-events-heading"
                  className="text-2xl font-extrabold text-ink sm:text-3xl"
                >
                  Daftar Event Aktif
                </h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-ink-2">
                Pilih arena kompetisi untuk mengirim dukungan suara kontingen atau
                menayangkan klasemen langsung di proyektor lapangan.
              </p>
            </div>
          </ScrollReveal>

          {events.length === 0 ? (
            <ScrollReveal delayMs={60}>
              <div className="card mt-8 p-6 md:p-8">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-accent">
                    <Calendar className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-2.5">
                    <h3 className="text-xl font-extrabold text-ink">
                      Belum Ada Event Publik Aktif
                    </h3>
                    <p className="max-w-xl text-sm leading-relaxed text-ink-2 sm:text-base">
                      Panitia belum mengaktifkan jadwal voting publik pada saat ini.
                      Silakan kembali menjelang lomba dimulai atau masuk ke ruang kendali
                      panitia untuk membuka sesi event.
                    </p>
                    <div className="pt-2">
                      <Link href="/admin/login" className="btn btn--primary">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Masuk Ruang Panitia</span>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {events.map((event, index) => {
                const countdown = computeVotingCountdown(
                  nowMs,
                  event.votingStartAt,
                  event.votingEndAt
                );
                const statusLabel =
                  countdown.phase === 'OPEN'
                    ? 'Voting Dibuka'
                    : countdown.phase === 'NOT_STARTED'
                      ? 'Segera Dibuka'
                      : 'Voting Ditutup';

                return (
                  <ScrollReveal key={event.id} delayMs={Math.min(index * 80, 160)}>
                    <SpotlightCard
                      as="article"
                      className={`h-full p-6 sm:p-7 ${
                        index === 0 ? 'border-accent/55' : ''
                      }`}
                    >
                      <div className="flex flex-1 flex-col justify-between gap-6">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="bib-plate px-2.5 py-1 text-xs">
                                ARENA #{String(index + 1).padStart(2, '0')}
                              </span>
                              <span
                                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-[7px] px-2.5 py-0.5 text-xs font-bold ${
                                  countdown.phase === 'OPEN'
                                    ? 'bg-accent-soft text-accent'
                                    : 'bg-paper-2 text-ink-2'
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    countdown.phase === 'OPEN' ? 'bg-success' : 'bg-muted'
                                  }`}
                                  aria-hidden="true"
                                />
                                {statusLabel}
                              </span>
                            </div>

                            {event.isFrozen ? (
                              <span className="inline-flex min-h-[28px] items-center gap-1.5 rounded-[7px] bg-sky-surface px-2.5 py-0.5 text-xs font-bold text-sky">
                                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Hasil Dibekukan</span>
                              </span>
                            ) : null}
                          </div>

                          <h3 className="mt-4 text-2xl font-extrabold text-ink">
                            {event.name}
                          </h3>

                          <dl className="mt-4 grid grid-cols-1 gap-3 rounded-[12px] border border-rule/70 bg-paper p-4 text-sm sm:grid-cols-3">
                            <div>
                              <dt className="text-xs font-semibold text-muted">Waktu Mulai</dt>
                              <dd className="num mt-1 font-bold text-ink">
                                {formatScheduleLabel(event.votingStartAt)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs font-semibold text-muted">Waktu Tutup</dt>
                              <dd className="num mt-1 font-bold text-ink">
                                {formatScheduleLabel(event.votingEndAt)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs font-semibold text-muted">Paket QRIS</dt>
                              <dd className="num mt-1 font-bold text-ink">
                                {event.paidVoteEnabled
                                  ? `${formatRupiah(event.votePrice)} / suara`
                                  : 'Tidak aktif'}
                              </dd>
                            </div>
                          </dl>
                        </div>

                        <div className="flex flex-col gap-3 sm:flex-row">
                          <Link
                            href={`/e/${event.slug}`}
                            className="btn btn--primary flex-1"
                          >
                            <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Buka Voting</span>
                          </Link>
                          <Link
                            href={`/leaderboard/${event.slug}`}
                            className="btn btn--secondary flex-1"
                          >
                            <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Layar Panggung</span>
                          </Link>
                        </div>
                      </div>
                    </SpotlightCard>
                  </ScrollReveal>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Asymmetric 5/7 Editorial & Ledger Role Architecture (RHYTHM 3, C-3) */}
        <section
          id="peran-akses"
          aria-labelledby="workflow-heading"
          className="border-t border-rule bg-paper-2/65 py-14 md:py-20"
        >
          <div className="container">
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
              {/* Sticky 5-Column Overview */}
              <div className="space-y-4 lg:sticky lg:top-24 lg:col-span-5">
                <ScrollReveal>
                  <div className="inline-flex items-center gap-2 rounded-[8px] border border-rule bg-plate px-3 py-1.5 text-xs font-extrabold text-accent">
                    <BrandLogo className="h-4 w-auto" />
                    <span>Arsitektur Operasional Lapangan</span>
                  </div>
                  <h2
                    id="workflow-heading"
                    className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl"
                  >
                    Tiga Jalur Akses Sesuai Peran di Arena
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-ink-2 sm:text-base">
                    Dirancang khusus mengikuti alur lomba baris-berbaris: dukungan penonton
                    dari tribun ponsel, proyeksi klasemen 16:9 di panggung utama, serta meja
                    rekap nilai juri yang memisahkan jenjang SMP dan SMA secara ketat.
                  </p>

                  <div className="mt-6 grid grid-cols-2 gap-3 rounded-[14px] border border-rule bg-plate p-4">
                    <div>
                      <span className="font-chunky block text-xl font-black text-accent">
                        SMP &amp; SMA
                      </span>
                      <span className="mt-0.5 block text-xs font-medium text-muted">
                        Klasemen &amp; kuota terpisah
                      </span>
                    </div>
                    <div>
                      <span className="font-chunky block text-xl font-black text-ink">
                        REAL-TIME
                      </span>
                      <span className="mt-0.5 block text-xs font-medium text-muted">
                        Sinkronisasi layar &amp; audit
                      </span>
                    </div>
                  </div>
                </ScrollReveal>
              </div>

              {/* 7-Column Numbered Role Ledger */}
              <div className="flex flex-col gap-5 lg:col-span-7">
                {/* Role 01: Supporter Mobile Voting */}
                <ScrollReveal>
                  <SpotlightCard className="p-6 sm:p-7">
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 rounded-[7px] bg-accent-soft px-3 py-1 text-xs font-bold text-accent">
                          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Jalur Penonton &amp; Alumni (Mobile)</span>
                        </span>
                        <span className="font-chunky text-sm font-black text-muted">
                          01
                        </span>
                      </div>

                      <h3 className="text-xl font-extrabold text-ink sm:text-2xl">
                        Voting Hybrid: 1 Suara Gratis Google &amp; Dukungan QRIS Instan
                      </h3>
                      <p className="text-sm leading-relaxed text-ink-2 sm:text-base">
                        Penonton memilih jenjang serta kategori favorit dari ponsel, lalu
                        menerima bukti pilih digital yang tercatat per akun maupun kode
                        transaksi pembayaran.
                      </p>

                      <ul className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                        <li className="rounded-[12px] border border-rule bg-paper p-3.5">
                          <div className="flex items-center gap-2 font-bold text-ink">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-success"
                              aria-hidden="true"
                            />
                            <span className="text-sm">1x Suara Gratis / Kategori</span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-2">
                            Verifikasi akun Google menjaga kuota suara gratis tetap adil pada
                            setiap kategori.
                          </p>
                        </li>
                        <li className="rounded-[12px] border border-rule bg-paper p-3.5">
                          <div className="flex items-center gap-2 font-bold text-ink">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-accent"
                              aria-hidden="true"
                            />
                            <span className="text-sm">Cutoff Aman QRIS 2 Menit</span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-2">
                            Pembuatan QRIS baru berhenti otomatis 2 menit sebelum penutupan
                            agar transaksi tidak melewati batas waktu.
                          </p>
                        </li>
                      </ul>

                      {featuredEvent ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                          <span className="text-xs font-medium text-muted">
                            Arena aktif:{' '}
                            <strong className="font-bold text-ink">
                              {featuredEvent.name}
                            </strong>
                          </span>
                          <Link
                            href={`/e/${featuredEvent.slug}`}
                            className="btn btn--primary"
                          >
                            <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Masuk Halaman Voting</span>
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </SpotlightCard>
                </ScrollReveal>

                {/* Role 02: Stage 16:9 Scoreboard */}
                <ScrollReveal delayMs={70}>
                  <SpotlightCard className="p-6 sm:p-7">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-accent">
                          <MonitorPlay className="h-5 w-5 shrink-0" aria-hidden="true" />
                          <h3 className="text-lg font-extrabold text-ink sm:text-xl">
                            Layar Klasemen Panggung 16:9
                          </h3>
                        </div>
                        <span className="font-chunky text-sm font-black text-muted">
                          02
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-ink-2">
                        Mode siaran kontras tinggi berpadu aksen biru kobalt pada podium Top
                        3, rotasi kategori otomatis dengan kendali jeda, ticker pesan
                        dukungan penonton, serta penguncian angka saat Freeze Mode aktif.
                      </p>
                      {featuredEvent ? (
                        <div className="pt-2">
                          <Link
                            href={`/leaderboard/${featuredEvent.slug}`}
                            className="btn btn--secondary w-full sm:w-auto"
                          >
                            <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Buka Mode Proyektor</span>
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </SpotlightCard>
                </ScrollReveal>

                {/* Role 03: Jury & Admin Control Room */}
                <ScrollReveal delayMs={140}>
                  <SpotlightCard className="p-6 sm:p-7">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-accent">
                          <ClipboardCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                          <h3 className="text-lg font-extrabold text-ink sm:text-xl">
                            Meja Rekap Juri &amp; Audit Panitia
                          </h3>
                        </div>
                        <span className="font-chunky text-sm font-black text-muted">
                          03
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-ink-2">
                        Input skor Juri 1 sampai Juri 4 langsung dari ponsel atau laptop,
                        lengkap dengan pengurangan penalti, deteksi konflik revisi, log audit
                        perubahan nilai, serta unduhan Berita Acara PDF dan Excel.
                      </p>
                      <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                        <Link
                          href="/admin/scoring"
                          className="btn btn--primary flex-1 sm:flex-none"
                        >
                          <span>Meja Skor Juri</span>
                        </Link>
                        <Link
                          href="/admin"
                          className="btn btn--secondary flex-1 sm:flex-none"
                        >
                          <span>Kontrol Event</span>
                        </Link>
                      </div>
                    </div>
                  </SpotlightCard>
                </ScrollReveal>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule bg-plate py-8">
        <div className="container flex flex-col items-start justify-between gap-5 text-xs text-muted md:flex-row md:items-center">
          <div className="flex items-center gap-3.5">
            <span className="flex h-9 w-10 shrink-0 items-center justify-center rounded-[9px] border border-rule bg-white text-[#014AAD]">
              <BrandLogo className="h-5 w-auto" />
            </span>
            <div>
              <p className="font-chunky text-sm font-extrabold text-ink">
                Garuda Arena LKBB
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Sistem E-Voting Publik Hybrid &amp; Rekapitulasi Juri Paskibra (SMP &amp; SMA)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <a
              href="#arena-events"
              className="inline-flex min-h-[44px] items-center rounded-[8px] px-2.5 font-bold text-ink-2 transition-colors hover:bg-paper-2 hover:text-accent"
            >
              Jadwal Event
            </a>
            <a
              href="#peran-akses"
              className="inline-flex min-h-[44px] items-center rounded-[8px] px-2.5 font-bold text-ink-2 transition-colors hover:bg-paper-2 hover:text-accent"
            >
              Alur Arena
            </a>
            <Link
              href="/admin/scoring"
              className="inline-flex min-h-[44px] items-center rounded-[8px] px-2.5 font-bold text-ink-2 transition-colors hover:bg-paper-2 hover:text-accent"
            >
              Input Nilai Juri
            </Link>
            <Link
              href="/admin/audit"
              className="inline-flex min-h-[44px] items-center rounded-[8px] px-2.5 font-bold text-ink-2 transition-colors hover:bg-paper-2 hover:text-accent"
            >
              Audit Skor
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
