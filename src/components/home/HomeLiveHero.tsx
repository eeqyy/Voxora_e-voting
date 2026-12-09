'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Clock,
  Copy,
  Lock,
  MonitorPlay,
  QrCode,
  ShieldCheck,
  Smartphone,
  Vote,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import type { PublicEventSummary } from '@/lib/public-event-data';
import { computeVotingCountdown, formatRupiah } from '@/lib/voting-display';

interface HomeLiveHeroProps {
  featuredEvent: PublicEventSummary;
}

export function HomeLiveHero({ featuredEvent }: HomeLiveHeroProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [previewMode, setPreviewMode] = useState<'voter' | 'stage'>('voter');
  const [origin, setOrigin] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    setNowMs(Date.now());
    setOrigin(window.location.origin);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = computeVotingCountdown(
    nowMs ?? Date.parse(featuredEvent.votingStartAt) + 1000,
    featuredEvent.votingStartAt,
    featuredEvent.votingEndAt
  );

  const votingUrl = origin
    ? `${origin}/e/${featuredEvent.slug}`
    : `/e/${featuredEvent.slug}`;

  const phaseText =
    countdown.phase === 'OPEN'
      ? 'Sesi Voting Aktif'
      : countdown.phase === 'NOT_STARTED'
        ? 'Menunggu Pembukaan'
        : 'Sesi Voting Selesai';

  async function handleCopyVotingLink() {
    try {
      await navigator.clipboard?.writeText(votingUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setCopiedUrl(false);
    }
  }

  return (
    <section className="arena-hero border-b border-[#60A5FA]/20">
      {/* Cropped official asymmetric 6-ray brand mark as structural hero motif (R-07) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-20 select-none text-[#7DD3FC] opacity-[0.11] sm:-right-10 lg:right-6"
      >
        <BrandLogo className="h-[280px] w-auto sm:h-[360px] lg:h-[440px]" />
      </div>

      <div className="container relative z-10 py-12 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Focal Left Column (7 cols) */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-[8px] border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  countdown.phase === 'OPEN' ? 'bg-[#34D399]' : 'bg-[#7DD3FC]'
                }`}
                aria-hidden="true"
              />
              <span>{phaseText}</span>
              <span className="text-white/40" aria-hidden="true">
                |
              </span>
              <span className="text-blue-100">Jenjang SMP &amp; SMA</span>
              {featuredEvent.isFrozen ? (
                <>
                  <span className="text-white/40" aria-hidden="true">
                    |
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#BAE6FD]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Freeze Mode
                  </span>
                </>
              ) : null}
            </div>

            <h1 className="max-w-[16ch] text-3xl font-black tracking-[-0.025em] text-white sm:text-5xl lg:text-[3.25rem]">
              {featuredEvent.name}
            </h1>

            <p className="max-w-[54ch] text-base leading-relaxed text-blue-100 sm:text-lg">
              Kirim dukungan suara untuk pasukan dan danton terbaik langsung dari ponsel
              Anda, atau tayangkan klasemen real-time di layar panggung utama.
            </p>

            {/* Live Countdown Scorebug Strip */}
            <div className="inline-flex max-w-full flex-wrap items-center gap-4 rounded-[14px] border border-[#93C5FD]/30 bg-[#020B1F]/75 px-4 py-3.5 sm:gap-5 sm:px-5">
              <div className="flex items-center gap-2 text-[#BAE6FD]">
                <Clock className="h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
                <span className="text-xs font-bold tracking-wide">
                  {countdown.phase === 'OPEN'
                    ? 'Sisa Waktu Voting'
                    : countdown.phase === 'NOT_STARTED'
                      ? 'Hitung Mundur Buka'
                      : 'Status Jadwal'}
                </span>
              </div>
              <span className="figure text-2xl font-black tracking-tight text-white sm:text-3xl">
                {nowMs === null
                  ? '--:--:--'
                  : countdown.phase === 'ENDED'
                    ? 'DITUTUP'
                    : countdown.formattedRemaining}
              </span>
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href={`/e/${featuredEvent.slug}`}
                className="btn btn--hero-light min-h-[50px] px-6 text-base font-extrabold"
              >
                <Vote className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Mulai Voting Peserta</span>
              </Link>
              <Link
                href={`/leaderboard/${featuredEvent.slug}`}
                className="btn min-h-[50px] border border-white/35 bg-white/10 px-5 text-sm font-bold text-white hover:bg-white/20"
              >
                <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Buka Layar Panggung</span>
              </Link>
            </div>
          </div>

          {/* Interactive Arena Dock Mockup (5 cols) */}
          <div className="lg:col-span-5">
            <div className="rounded-[18px] border border-[#93C5FA]/25 bg-[#04122C]/92 p-5 text-white shadow-2xl sm:p-6">
              <div
                role="tablist"
                aria-label="Mode akses cepat event"
                className="grid grid-cols-2 gap-1.5 rounded-[12px] bg-[#020919] p-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewMode === 'voter'}
                  onClick={() => setPreviewMode('voter')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[9px] px-3 py-2 text-xs font-bold transition-all duration-[160ms] active:scale-[0.99] ${
                    previewMode === 'voter'
                      ? 'bg-[#014AAD] text-white shadow-sm ring-1 ring-[#60A5FA]/40'
                      : 'text-blue-200 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Scan HP Supporter</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewMode === 'stage'}
                  onClick={() => setPreviewMode('stage')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[9px] px-3 py-2 text-xs font-bold transition-all duration-[160ms] active:scale-[0.99] ${
                    previewMode === 'stage'
                      ? 'bg-[#014AAD] text-white shadow-sm ring-1 ring-[#60A5FA]/40'
                      : 'text-blue-200 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Info Mode Panggung</span>
                </button>
              </div>

              {previewMode === 'voter' ? (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-col items-center gap-4 sm:flex-row">
                    <div className="shrink-0 rounded-[14px] bg-white p-3 text-[#014AAD] shadow-md">
                      <QRCodeSVG
                        value={votingUrl}
                        size={126}
                        bgColor="#FFFFFF"
                        fgColor="#014AAD"
                        level="M"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7DD3FC]">
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Akses Cepat Tribun</span>
                      </div>
                      <p className="text-sm font-bold leading-snug text-white">
                        Pindai QR untuk membuka daftar kontingen SMP &amp; SMA di ponsel.
                      </p>
                      <p className="text-xs leading-relaxed text-blue-200">
                        {[
                          featuredEvent.freeVoteEnabled ? '1 suara gratis via Google' : null,
                          featuredEvent.paidVoteEnabled
                            ? `Paket QRIS ${formatRupiah(featuredEvent.votePrice)}/suara`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Voting dikelola langsung oleh panitia'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-[10px] border border-white/15 bg-[#020919]/80 px-3 py-2">
                    <span className="min-w-0 truncate font-mono text-xs text-blue-200">
                      {votingUrl}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyVotingLink}
                      aria-label="Salin tautan halaman voting"
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[8px] border border-[#60A5FA]/35 bg-[#014AAD] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#0B63CE] active:translate-y-[1px]"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Salin Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-3.5">
                  <div className="rounded-[12px] border border-[#60A5FA]/25 bg-[#071B42] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#7DD3FC]">
                        Tampilan Proyektor / LED 16:9
                      </p>
                      <span className="font-chunky rounded-[5px] bg-[#014AAD] px-2 py-0.5 text-[10px] font-extrabold text-white">
                        LIVE 16:9
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-blue-100">
                      Dilengkapi podium Top 3, rotasi kategori otomatis dengan tombol jeda,
                      mode layar penuh, dan penguncian skor saat Freeze Mode aktif.
                    </p>

                    {/* Visual Stage Mockup Bars */}
                    <div
                      aria-hidden="true"
                      className="mt-3.5 grid grid-cols-3 items-end gap-2 rounded-[10px] bg-[#020919]/80 p-3"
                    >
                      <div className="space-y-1 text-center">
                        <span className="font-chunky block text-[10px] font-bold text-blue-200">
                          #02
                        </span>
                        <div className="h-7 rounded-[6px] bg-[#1E40AF]" />
                      </div>
                      <div className="space-y-1 text-center">
                        <span className="font-chunky block text-[10px] font-extrabold text-[#7DD3FC]">
                          #01
                        </span>
                        <div className="h-11 rounded-[6px] bg-gradient-to-t from-[#014AAD] to-[#38BDF8]" />
                      </div>
                      <div className="space-y-1 text-center">
                        <span className="font-chunky block text-[10px] font-bold text-blue-200">
                          #03
                        </span>
                        <div className="h-5 rounded-[6px] bg-[#1E3A8A]" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-[10px] border border-white/15 bg-[#020919]/80 px-3.5 py-2.5 text-xs">
                    <span className="text-blue-200">Akses Juri &amp; Panitia</span>
                    <Link
                      href="/admin/scoring"
                      className="inline-flex min-h-[36px] items-center gap-1.5 font-bold text-[#7DD3FC] underline underline-offset-4 hover:text-white"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Buka Meja Skor</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
