'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Pause,
  Play,
  Radio,
  Sun,
  WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { FormationCrest } from '@/components/ui/FormationCrest';
import type {
  CategoryLeaderboard,
  LeaderboardRow,
  PublicLeaderboardPayload,
} from '@/lib/public-event-data';
import { createBrowserSupabase } from '@/lib/supabase/client';
import {
  computeVotingCountdown,
  formatDisplayNumber,
} from '@/lib/voting-display';

export interface StageLeaderboardClientProps {
  initialData: PublicLeaderboardPayload;
}

const AUTO_ROTATE_INTERVAL_MS = 15_000;
const TICKER_ROTATE_INTERVAL_MS = 5_000;

function computePreviousRankMap(
  leaderboards: CategoryLeaderboard[]
): Record<string, Record<string, number>> {
  const map: Record<string, Record<string, number>> = {};
  for (const board of leaderboards) {
    const ranks: Record<string, number> = {};
    board.rows.forEach((row, index) => {
      ranks[row.contingentId] = index + 1;
    });
    map[board.voteCategoryId] = ranks;
  }
  return map;
}

function getRankDelta(
  previousRanks: Record<string, Record<string, number>>,
  categoryId: string,
  contingentId: string,
  currentRank: number
): 'up' | 'down' | 'same' {
  const prev = previousRanks[categoryId]?.[contingentId];
  if (prev === undefined || prev === currentRank) {
    return 'same';
  }
  return currentRank < prev ? 'up' : 'down';
}

export function StageLeaderboardClient({
  initialData,
}: StageLeaderboardClientProps) {
  const [data, setData] = useState<PublicLeaderboardPayload>(initialData);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isAutoRotatePaused, setIsAutoRotatePaused] = useState<boolean>(false);
  const [isTickerPaused, setIsTickerPaused] = useState<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [stageNightMode, setStageNightMode] = useState<boolean>(true);
  const [spotlightContingentId, setSpotlightContingentId] = useState<string | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [tickerIndex, setTickerIndex] = useState<number>(0);
  const [voteOrigin, setVoteOrigin] = useState<string>('');

  const previousRanksRef = useRef<Record<string, Record<string, number>>>(
    computePreviousRankMap(initialData.leaderboards)
  );
  const [previousRanks, setPreviousRanks] = useState<
    Record<string, Record<string, number>>
  >({});

  useEffect(() => {
    setVoteOrigin(window.location.origin);

    function onFullscreenChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(data.event.slug)}/leaderboard`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const latest = (await res.json()) as PublicLeaderboardPayload;

      setPreviousRanks(previousRanksRef.current);
      previousRanksRef.current = computePreviousRankMap(latest.leaderboards);
      setData(latest);
      setIsOffline(false);
    } catch {
      setIsOffline(true);
    }
  }, [data.event.slug]);

  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createBrowserSupabase>['channel']> | null =
      null;
    let supabase: ReturnType<typeof createBrowserSupabase> | null = null;

    try {
      supabase = createBrowserSupabase();
      channel = supabase
        .channel(`stage-leaderboard-${data.event.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'contingent_vote_totals',
          },
          () => {
            void refreshLeaderboard();
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'events',
            filter: `id=eq.${data.event.id}`,
          },
          () => {
            void refreshLeaderboard();
          }
        )
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            setIsOffline(false);
          } else if (
            status === 'CHANNEL_ERROR' ||
            status === 'TIMED_OUT' ||
            status === 'CLOSED'
          ) {
            setIsOffline(true);
          }
        });
    } catch {
      // Browser client env unavailable in isolated unit tests
    }

    return () => {
      if (supabase && channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [data.event.id, refreshLeaderboard]);

  const totalBoards = data.leaderboards.length;

  useEffect(() => {
    if (activeIndex >= totalBoards && totalBoards > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, totalBoards]);

  useEffect(() => {
    if (isAutoRotatePaused || totalBoards <= 1) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalBoards);
    }, AUTO_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isAutoRotatePaused, totalBoards]);

  useEffect(() => {
    if (data.event.isFrozen || isTickerPaused || data.tickerMessages.length <= 1) {
      if (data.event.isFrozen) {
        setTickerIndex(0);
      }
      return;
    }

    const timer = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % data.tickerMessages.length);
    }, TICKER_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [data.event.isFrozen, isTickerPaused, data.tickerMessages.length]);

  const activeBoard = data.leaderboards[activeIndex] ?? null;

  const countdown = computeVotingCountdown(
    nowMs,
    data.event.votingStartAt,
    data.event.votingEndAt
  );

  const stageStatusLabel = data.event.isFrozen
    ? 'HASIL DIBEKUKAN'
    : countdown.phase === 'OPEN'
      ? 'SIARAN LANGSUNG'
      : countdown.phase === 'NOT_STARTED'
        ? 'MENUNGGU PEMBUKAAN'
        : 'VOTING SELESAI';

  const voteUrl = voteOrigin
    ? `${voteOrigin}/e/${data.event.slug}`
    : `/e/${data.event.slug}`;

  const topThreePodium = useMemo(() => {
    if (!activeBoard || data.event.isFrozen) {
      return [] as Array<{ rank: number; row: LeaderboardRow }>;
    }
    const rows = activeBoard.rows;
    const first = rows[0] ? { rank: 1, row: rows[0] } : null;
    const second = rows[1] ? { rank: 2, row: rows[1] } : null;
    const third = rows[2] ? { rank: 3, row: rows[2] } : null;
    // Stepped podium visual order: #2 (left), #1 (center), #3 (right)
    return [second, first, third].filter(
      (item): item is { rank: number; row: LeaderboardRow } => item !== null
    );
  }, [activeBoard, data.event.isFrozen]);

  const rankFourToTen = useMemo(() => {
    if (!activeBoard || data.event.isFrozen) {
      return [] as Array<{ rank: number; row: LeaderboardRow }>;
    }
    return activeBoard.rows.slice(3, 10).map((row, idx) => ({
      rank: idx + 4,
      row,
    }));
  }, [activeBoard, data.event.isFrozen]);

  const boardTotals = useMemo(() => {
    if (!activeBoard || data.event.isFrozen || activeBoard.rows.length === 0) {
      return { maxVotes: 1, sumVotes: 0, leadMargin: 0 };
    }
    const counts = activeBoard.rows.map((r) =>
      typeof r.totalVotes === 'number' ? Math.max(0, r.totalVotes) : 0
    );
    const maxVotes = Math.max(1, ...counts);
    const sumVotes = counts.reduce((acc, val) => acc + val, 0);
    const firstVotes = counts[0] ?? 0;
    const secondVotes = counts[1] ?? 0;
    return {
      maxVotes,
      sumVotes,
      leadMargin: Math.max(0, firstVotes - secondVotes),
    };
  }, [activeBoard, data.event.isFrozen]);

  const activeTickerText = data.event.isFrozen
    ? 'Voting masih berlangsung, perolehan suara dikunci menjelang pengumuman.'
    : data.tickerMessages[tickerIndex] ||
      'Pindai kode QR di kanan atas untuk memberikan 1 suara gratis atau paket dukungan QRIS.';

  function handlePrevBoard() {
    if (totalBoards <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalBoards) % totalBoards);
  }

  function handleNextBoard() {
    if (totalBoards <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalBoards);
  }

  async function handleToggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen API restrictions in headless or embedded contexts
    }
  }

  function handleToggleSpotlight(contingentId: string) {
    setSpotlightContingentId((prev) => (prev === contingentId ? null : contingentId));
  }

  return (
    <div
      data-surface={stageNightMode ? 'night-pour' : undefined}
      data-theme={stageNightMode ? 'dark' : 'light'}
      className="min-h-dvh bg-paper text-ink transition-colors"
    >
      <div className="mx-auto flex min-h-dvh max-w-[1640px] flex-col justify-between px-4 py-4 sm:px-6 lg:px-8">
        {/* Stage Broadcast Scorebug Header */}
        <header className="scorebug-hud rounded-[16px] border border-rule px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <Link
                href={`/e/${data.event.slug}`}
                aria-label="Kembali ke halaman voting"
                className="mt-0.5 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-rule bg-plate text-ink transition-colors hover:border-accent hover:bg-paper-2"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-[6px] px-3 py-0.5 text-xs font-extrabold tracking-wide ${
                      data.event.isFrozen
                        ? 'bg-gold-bright text-[#09152E]'
                        : 'bg-accent text-accent-ink'
                    }`}
                  >
                    {data.event.isFrozen ? (
                      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{stageStatusLabel}</span>
                  </span>

                  <span className="inline-flex min-h-[28px] items-center gap-1.5 rounded-[6px] border border-rule bg-paper-2 px-3 py-0.5 text-xs font-bold text-ink">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                    <span className="figure text-sm">
                      {countdown.phase === 'OPEN'
                        ? countdown.formattedRemaining
                        : countdown.phase === 'NOT_STARTED'
                          ? `Buka ${countdown.formattedRemaining}`
                          : '00:00:00'}
                    </span>
                  </span>

                  {!data.event.isFrozen && activeBoard ? (
                    <span className="figure inline-flex min-h-[28px] items-center rounded-[6px] border border-rule bg-paper-2 px-2.5 py-0.5 text-xs font-bold text-ink-2">
                      Total Suara Kategori: {boardTotals.sumVotes}
                    </span>
                  ) : null}

                  {isOffline ? (
                    <span
                      role="status"
                      className="inline-flex min-h-[28px] items-center gap-1.5 rounded-[6px] border border-error/50 bg-paper-2 px-3 py-0.5 text-xs font-bold text-error"
                    >
                      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Offline / Reconnecting</span>
                    </span>
                  ) : null}
                </div>

                <h1 className="mt-1.5 truncate text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  {data.event.name}
                </h1>

                {activeBoard ? (
                  <p className="mt-0.5 text-sm font-semibold text-ink-2 sm:text-base">
                    Kategori Aktif:{' '}
                    <span className="font-bold text-ink">
                      {activeBoard.voteCategoryName}
                    </span>{' '}
                    · Jenjang{' '}
                    <span className="font-bold text-gold">{activeBoard.division}</span>
                  </p>
                ) : null}
              </div>
            </div>

            {/* Stage Operator Controls + QR */}
            <nav
              aria-label="Kendali layar panggung"
              className="flex flex-wrap items-center gap-2.5"
            >
              <button
                type="button"
                onClick={() => setStageNightMode((prev) => !prev)}
                aria-label={
                  stageNightMode
                    ? 'Beralih ke mode panggung terang'
                    : 'Beralih ke mode panggung malam'
                }
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-rule bg-paper-2 px-3 text-xs font-semibold text-ink transition-colors hover:border-accent hover:bg-paper-3"
              >
                {stageNightMode ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreen ? 'Keluar layar penuh' : 'Tampilkan layar penuh'}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-rule bg-paper-2 px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent hover:bg-paper-3"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="hidden xl:inline">
                  {isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}
                </span>
              </button>

              {totalBoards > 1 ? (
                <div className="flex items-center gap-1.5 rounded-[10px] border border-rule bg-paper-2 p-1">
                  <button
                    type="button"
                    onClick={handlePrevBoard}
                    disabled={totalBoards <= 1}
                    aria-label="Kategori sebelumnya"
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[8px] text-ink transition-colors hover:bg-paper-3"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAutoRotatePaused((p) => !p)}
                    disabled={totalBoards <= 1}
                    aria-label={
                      isAutoRotatePaused
                        ? 'Lanjutkan rotasi otomatis'
                        : 'Jeda rotasi otomatis'
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] bg-accent px-3 py-1.5 text-xs font-bold text-accent-ink transition-colors hover:bg-accent-deep"
                  >
                    {isAutoRotatePaused ? (
                      <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="figure">
                      {activeIndex + 1}/{totalBoards}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextBoard}
                    disabled={totalBoards <= 1}
                    aria-label="Kategori berikutnya"
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[8px] text-ink transition-colors hover:bg-paper-3"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              <Link
                href={`/e/${data.event.slug}`}
                className="flex items-center gap-3 rounded-[12px] border border-rule bg-paper-2 p-2 transition-colors hover:border-accent"
                aria-label="Scan QR untuk membuka halaman voting"
              >
                <div className="rounded-[8px] bg-white p-1.5 text-[#09152E]">
                  <QRCodeSVG
                    value={voteUrl}
                    size={64}
                    bgColor="#FFFFFF"
                    fgColor="#09152E"
                    level="M"
                  />
                </div>
                <div className="hidden pr-1 sm:block">
                  <p className="text-xs font-bold text-ink">Scan &amp; Vote</p>
                  <p className="figure text-xs text-muted">/e/{data.event.slug}</p>
                </div>
              </Link>
            </nav>
          </div>

          {/* Direct Category Pill Switcher for Stage Operators */}
          {totalBoards > 1 ? (
            <div
              role="tablist"
              aria-label="Pilih kategori klasemen panggung"
              className="mt-3 flex gap-2 overflow-x-auto border-t border-rule pt-3"
            >
              {data.leaderboards.map((board, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={board.voteCategoryId}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveIndex(idx)}
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-[8px] px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'bg-accent text-accent-ink shadow-sm'
                        : 'border border-rule bg-paper-2 text-ink-2 hover:border-accent hover:text-ink'
                    }`}
                  >
                    <span className="rounded-[4px] bg-black/20 px-1.5 py-0.5 text-[10px]">
                      {board.division}
                    </span>
                    <span>{board.voteCategoryName}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </header>

        {/* Main Stage Body */}
        <main className="my-5 flex-1">
          {!activeBoard ? (
            <div className="card p-10 text-center">
              <p className="text-lg font-semibold text-ink-2">
                Belum ada kategori voting yang dikonfigurasi pada event ini.
              </p>
            </div>
          ) : data.event.isFrozen ? (
            <section
              aria-label="Mode Freeze Aktif"
              className="card flex flex-col justify-between p-6 sm:p-10"
            >
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-[14px] bg-gold-surface text-gold ring-2 ring-gold-bright/50">
                  <Lock className="h-8 w-8" aria-hidden="true" />
                </div>
                <h2 className="mt-5 text-2xl font-extrabold text-ink sm:text-4xl">
                  Perolehan Suara Dikunci Menjelang Pengumuman
                </h2>
                <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-2">
                  Hasil sementara pada kategori{' '}
                  <strong className="text-ink">{activeBoard.voteCategoryName}</strong> (
                  {activeBoard.division}) sedang dibekukan oleh panitia. Dukungan penonton
                  masih dapat dikirimkan melalui kode QR di atas hingga waktu berakhir.
                </p>
              </div>

              <div className="mt-6 border-t border-rule pt-5">
                <p className="mb-3 text-xs font-bold tracking-wide text-muted">
                  DAFTAR PESERTA JENJANG {activeBoard.division} (URUT NOMOR TAMPIL)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {activeBoard.rows.map((row) => (
                    <div
                      key={row.contingentId}
                      className="flex items-center justify-between gap-3 rounded-[10px] border border-rule bg-paper-2 px-3.5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="bib-plate px-2 py-0.5 text-xs">
                          {formatDisplayNumber(row.displayNumber)}
                        </span>
                        <p className="truncate text-sm font-bold text-ink">
                          {row.schoolName}
                        </p>
                      </div>
                      <Lock
                        className="h-4 w-4 shrink-0 text-gold"
                        aria-hidden="true"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left 5/12 cols: Stepped Championship Podium (#2, #1, #3) */}
              <section
                aria-label="Podium 3 Besar"
                className="card flex flex-col justify-between p-5 sm:p-6 lg:col-span-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3.5">
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 text-gold" aria-hidden="true" />
                    <div>
                      <h2 className="text-xl font-extrabold text-ink">Podium 3 Besar</h2>
                      <p className="text-xs font-medium text-ink-2">
                        Klik kartu peserta untuk menyorot kontingen saat pembacaan MC
                      </p>
                    </div>
                  </div>
                  {boardTotals.leadMargin > 0 && activeBoard.rows.length >= 2 ? (
                    <span className="figure rounded-[6px] bg-gold-surface px-2.5 py-1 text-xs font-extrabold text-gold">
                      Selisih #1: +{boardTotals.leadMargin} suara
                    </span>
                  ) : null}
                </div>

                <div className="mt-5 grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                  {topThreePodium.map(({ rank, row }) => {
                    const votes = row.totalVotes ?? 0;
                    const sharePercent =
                      boardTotals.sumVotes > 0
                        ? Math.round((votes / boardTotals.sumVotes) * 100)
                        : 0;
                    const isFirst = rank === 1;
                    const isSecond = rank === 2;
                    const isSpotlit = spotlightContingentId === row.contingentId;

                    const medalClasses = isFirst
                      ? 'bg-[#F59E0B] text-[#09152E]'
                      : isSecond
                        ? 'bg-[#CBD5E1] text-[#09152E]'
                        : 'bg-[#FDBA74] text-[#09152E]';

                    return (
                      <button
                        key={row.contingentId}
                        type="button"
                        onClick={() => handleToggleSpotlight(row.contingentId)}
                        aria-pressed={isSpotlit}
                        className={`group flex w-full flex-col justify-between rounded-[14px] p-4 text-left transition-all ${
                          isFirst
                            ? 'podium-champion bg-paper-2 sm:min-h-[320px]'
                            : 'border border-rule bg-paper hover:border-accent sm:min-h-[268px]'
                        } ${isSpotlit ? 'ring-2 ring-focus' : ''}`}
                      >
                        <div className="w-full">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`figure inline-flex min-h-[28px] items-center rounded-[6px] px-2.5 py-0.5 text-sm font-extrabold ${medalClasses}`}
                            >
                              #{rank}
                            </span>
                            <span className="bib-plate px-2 py-0.5 text-xs">
                              {formatDisplayNumber(row.displayNumber)}
                            </span>
                          </div>

                          <div className="mt-3 aspect-[16/10] w-full overflow-hidden rounded-[10px] border border-rule bg-paper-3">
                            {row.photoUrl ? (
                              <img
                                src={row.photoUrl}
                                alt={`Foto ${row.schoolName}`}
                                width={320}
                                height={200}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <FormationCrest
                                displayNumber={row.displayNumber}
                                division={row.division}
                                schoolName={row.schoolName}
                                size="sm"
                              />
                            )}
                          </div>

                          <h3 className="mt-3 text-base font-extrabold leading-snug text-ink group-hover:text-gold">
                            {row.schoolName}
                          </h3>
                          {row.teamName ? (
                            <p className="mt-0.5 truncate text-xs text-ink-2">
                              {row.teamName}
                            </p>
                          ) : null}
                        </div>

                        <div className="mt-4 w-full border-t border-rule pt-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="figure text-3xl font-extrabold text-ink">
                              {votes}
                            </p>
                            <span className="figure text-xs font-bold text-muted">
                              {sharePercent}% porsi
                            </span>
                          </div>
                          <p className="text-[11px] font-medium text-ink-2">
                            {isSpotlit ? 'Disorot di Panggung' : 'suara sah masuk'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Right 6/12 cols: Ranks 4-10 Telemetry Standings Ladder */}
              <section
                aria-label="Klasemen Peringkat 4 sampai 10"
                className="card flex flex-col p-5 sm:p-6 lg:col-span-6"
              >
                <div className="flex items-center justify-between gap-2 border-b border-rule pb-3.5">
                  <div>
                    <h2 className="text-xl font-extrabold text-ink">
                      Tangga Klasemen Peringkat 4 sampai 10
                    </h2>
                    <p className="text-xs font-medium text-ink-2">
                      Pembaruan otomatis setiap suara baru terverifikasi
                    </p>
                  </div>
                  <span className="figure rounded-[6px] bg-paper-2 px-2.5 py-1 text-xs font-bold text-muted">
                    {activeBoard.rows.length} Kontingen
                  </span>
                </div>

                {rankFourToTen.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
                    <p className="text-sm font-medium text-ink-2">
                      Seluruh kontingen pada kategori ini berada di 3 besar podium utama.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {rankFourToTen.map(({ rank, row }) => {
                      const votes = row.totalVotes ?? 0;
                      const scale = Math.max(
                        0.03,
                        Math.min(1, votes / boardTotals.maxVotes)
                      );
                      const sharePct =
                        boardTotals.sumVotes > 0
                          ? Math.round((votes / boardTotals.sumVotes) * 100)
                          : 0;
                      const delta = getRankDelta(
                        previousRanks,
                        activeBoard.voteCategoryId,
                        row.contingentId,
                        rank
                      );
                      const isSpotlit = spotlightContingentId === row.contingentId;

                      return (
                        <li key={row.contingentId}>
                          <button
                            type="button"
                            onClick={() => handleToggleSpotlight(row.contingentId)}
                            aria-pressed={isSpotlit}
                            className={`w-full rounded-[12px] border p-3 text-left transition-colors ${
                              isSpotlit
                                ? 'border-gold-bright bg-paper-2 ring-1 ring-gold-bright'
                                : 'border-rule bg-paper hover:border-accent hover:bg-paper-2'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="figure inline-flex min-w-[38px] items-center justify-center rounded-[6px] bg-paper-3 px-2 py-1 text-sm font-extrabold text-ink">
                                  #{rank}
                                </span>
                                <span className="bib-plate px-2 py-0.5 text-xs">
                                  {formatDisplayNumber(row.displayNumber)}
                                </span>
                                <span className="truncate text-base font-bold text-ink">
                                  {row.schoolName}
                                </span>
                              </div>

                              <div className="flex shrink-0 items-center gap-3">
                                {delta === 'up' ? (
                                  <ArrowUp
                                    className="h-4 w-4 text-success"
                                    aria-label="Naik peringkat"
                                  />
                                ) : delta === 'down' ? (
                                  <ArrowDown
                                    className="h-4 w-4 text-error"
                                    aria-label="Turun peringkat"
                                  />
                                ) : (
                                  <Minus
                                    className="h-4 w-4 text-muted"
                                    aria-hidden="true"
                                  />
                                )}
                                <div className="min-w-[88px] text-right">
                                  <span className="figure block text-base font-extrabold text-ink">
                                    {votes} suara
                                  </span>
                                  <span className="figure block text-[11px] text-muted">
                                    {sharePct}% porsi
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div
                              aria-hidden="true"
                              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-paper-3"
                            >
                              <div
                                className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-300 ease-out motion-reduce:transition-none"
                                style={{ transform: `scaleX(${scale})` }}
                              />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </main>

        {/* Broadcast Lower-Third Ticker Footer */}
        <footer className="rounded-[14px] border border-rule bg-plate px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="shrink-0 rounded-[6px] bg-gold-bright px-2.5 py-1 text-xs font-extrabold tracking-wide text-[#09152E]">
                {data.event.isFrozen ? 'INFO PANITIA' : 'PESAN TRIBUN'}
              </span>
              <p className="truncate text-sm font-semibold text-ink sm:text-base">
                {activeTickerText}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {!data.event.isFrozen && data.tickerMessages.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setIsTickerPaused((prev) => !prev)}
                  aria-label={
                    isTickerPaused
                      ? 'Lanjutkan pergantian pesan tribun'
                      : 'Jeda pergantian pesan tribun'
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-rule bg-paper-2 px-2.5 py-1 text-xs font-semibold text-ink hover:border-accent"
                >
                  {isTickerPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="figure">
                    {tickerIndex + 1}/{data.tickerMessages.length}
                  </span>
                </button>
              ) : null}

              <span
                className={`figure inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-extrabold ${
                  data.event.isFrozen
                    ? 'bg-gold-surface text-gold'
                    : 'bg-accent-soft text-accent'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    data.event.isFrozen ? 'bg-gold-bright' : 'bg-success'
                  }`}
                  aria-hidden="true"
                />
                {data.event.isFrozen ? 'MODE BEKU' : 'LIVE'}
              </span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
