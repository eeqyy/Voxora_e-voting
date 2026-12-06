'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Minus,
  Pause,
  Play,
  Radio,
  WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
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
  const [isOffline, setIsOffline] = useState<boolean>(false);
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
    if (data.event.isFrozen || data.tickerMessages.length <= 1) {
      setTickerIndex(0);
      return;
    }

    const timer = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % data.tickerMessages.length);
    }, TICKER_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [data.event.isFrozen, data.tickerMessages.length]);

  const activeBoard = data.leaderboards[activeIndex] ?? null;

  const countdown = computeVotingCountdown(
    nowMs,
    data.event.votingStartAt,
    data.event.votingEndAt
  );

  const stageStatusLabel = data.event.isFrozen
    ? 'HASIL DIBEKUKAN'
    : countdown.phase === 'OPEN'
      ? 'LIVE VOTING'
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
    // Visual podium order: #2 (left), #1 (center), #3 (right)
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

  const maxVotesInBoard = useMemo(() => {
    if (!activeBoard || data.event.isFrozen || activeBoard.rows.length === 0) {
      return 1;
    }
    return Math.max(
      1,
      ...activeBoard.rows.map((r) => (typeof r.totalVotes === 'number' ? r.totalVotes : 0))
    );
  }, [activeBoard, data.event.isFrozen]);

  const activeTickerText = data.event.isFrozen
    ? 'Voting masih berlangsung, perolehan suara dikunci menjelang pengumuman.'
    : data.tickerMessages[tickerIndex] ||
      'Pindai kode QR untuk memberikan suara gratis dan dukungan QRIS.';

  function handlePrevBoard() {
    if (totalBoards <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalBoards) % totalBoards);
  }

  function handleNextBoard() {
    if (totalBoards <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalBoards);
  }

  return (
    <div
      data-surface="night-pour"
      className="min-h-dvh bg-paper text-ink"
    >
      <div className="mx-auto flex min-h-dvh max-w-[1600px] flex-col justify-between px-4 py-4 sm:px-6 lg:px-8">
        {/* Stage Header (~12%) */}
        <header className="border-b-[3px] border-ink pb-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex min-h-[30px] items-center gap-1.5 border-2 border-ink bg-accent px-3 py-0.5 text-sm font-medium text-accent-ink">
                  {data.event.isFrozen ? (
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{stageStatusLabel}</span>
                </span>

                <span className="inline-flex min-h-[30px] items-center gap-1.5 border-2 border-ink bg-paper-2 px-3 py-0.5 text-sm font-medium text-ink">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="figure">
                    {countdown.phase === 'OPEN'
                      ? countdown.formattedRemaining
                      : countdown.phase === 'NOT_STARTED'
                        ? `Buka ${countdown.formattedRemaining}`
                        : '00:00:00'}
                  </span>
                </span>

                {isOffline ? (
                  <span
                    role="status"
                    className="inline-flex min-h-[30px] items-center gap-1.5 border-2 border-ink bg-paper-2 px-3 py-0.5 text-sm font-medium text-error"
                  >
                    <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Offline / Reconnecting</span>
                  </span>
                ) : null}
              </div>

              <h1 className="mt-2 truncate text-2xl text-ink sm:text-3xl">
                {data.event.name}
              </h1>

              {activeBoard ? (
                <p className="mt-1 text-base font-medium text-ink-2">
                  Kategori: <span className="text-ink">{activeBoard.voteCategoryName}</span>{' '}
                  • Jenjang <span className="text-ink">{activeBoard.division}</span>
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {totalBoards > 1 ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevBoard}
                    disabled={totalBoards <= 1}
                    aria-label="Kategori sebelumnya"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-2 border-ink bg-paper-2 text-ink transition-colors duration-150 motion-reduce:transition-none hover:bg-paper-3 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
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
                    className="inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink bg-paper-2 px-3 py-2 text-sm font-medium text-ink transition-colors duration-150 motion-reduce:transition-none hover:bg-paper-3 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                  >
                    {isAutoRotatePaused ? (
                      <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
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
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-2 border-ink bg-paper-2 text-ink transition-colors duration-150 motion-reduce:transition-none hover:bg-paper-3 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              <Link
                href={`/e/${data.event.slug}`}
                className="flex items-center gap-3 border-2 border-ink bg-paper-2 p-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                aria-label="Scan QR untuk membuka halaman voting"
              >
                <div className="border border-ink bg-[var(--color-plate-ink)] p-1.5 text-[var(--color-accent-ink)]">
                  <QRCodeSVG
                    value={voteUrl}
                    size={68}
                    bgColor="transparent"
                    fgColor="currentColor"
                    level="M"
                  />
                </div>
                <div className="hidden sm:block">
                  <p className="text-xs font-medium text-ink">Scan untuk Vote</p>
                  <p className="figure text-xs text-ink-2">/e/{data.event.slug}</p>
                </div>
              </Link>
            </div>
          </div>
        </header>

        {/* Main Stage Body */}
        <main className="my-5 flex-1">
          {!activeBoard ? (
            <div className="card p-8 text-center">
              <p className="text-lg text-ink-2">
                Belum ada kategori voting yang dikonfigurasi pada event ini.
              </p>
            </div>
          ) : data.event.isFrozen ? (
            <section
              aria-label="Mode Freeze Aktif"
              className="card flex flex-col justify-between p-6 sm:p-8"
            >
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center border-[3px] border-ink bg-accent text-accent-ink">
                  <Lock className="h-8 w-8" aria-hidden="true" />
                </div>
                <h2 className="mt-5 text-2xl text-ink sm:text-3xl">
                  Perolehan Suara Dikunci Menjelang Pengumuman
                </h2>
                <p className="mt-3 max-w-2xl text-base text-ink-2">
                  Hasil sementara pada kategori {activeBoard.voteCategoryName} (
                  {activeBoard.division}) sedang dibekukan oleh panitia. Dukungan
                  masih dapat dikirimkan melalui QR voting hingga waktu berakhir.
                </p>
              </div>

              <div className="mt-4 border-t-2 border-ink pt-5">
                <p className="mb-3 text-sm font-medium text-ink-2">
                  Daftar Peserta Jenjang {activeBoard.division} (Urut Nomor Tampil)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {activeBoard.rows.map((row) => (
                    <div
                      key={row.contingentId}
                      className="flex items-center justify-between gap-3 border-2 border-ink bg-paper-2 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <span className="figure text-xs font-medium text-muted">
                          {formatDisplayNumber(row.displayNumber)}
                        </span>
                        <p className="truncate text-sm font-medium text-ink">
                          {row.schoolName}
                        </p>
                      </div>
                      <Lock
                        className="h-4 w-4 shrink-0 text-ink-2"
                        aria-hidden="true"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left 40% (~5/12 cols): Top 3 Podium (#2, #1, #3) */}
              <section
                aria-label="Podium 3 Besar"
                className="card flex flex-col justify-between p-5 lg:col-span-5"
              >
                <div className="border-b-2 border-ink pb-3">
                  <h2 className="text-xl text-ink">Podium 3 Besar</h2>
                  <p className="text-sm text-ink-2">
                    {activeBoard.voteCategoryName} • {activeBoard.division}
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                  {topThreePodium.map(({ rank, row }) => {
                    const votes = row.totalVotes ?? 0;
                    const ratioPercent =
                      maxVotesInBoard > 0
                        ? Math.round((votes / maxVotesInBoard) * 100)
                        : 0;
                    const isFirst = rank === 1;

                    return (
                      <div
                        key={row.contingentId}
                        className={`flex flex-col justify-between border-2 border-ink p-4 ${
                          isFirst
                            ? 'bg-paper-2 sm:min-h-[260px]'
                            : 'bg-paper sm:min-h-[210px]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`figure inline-flex min-h-[28px] items-center px-2.5 py-0.5 text-base font-medium border-2 border-ink ${
                                isFirst
                                  ? 'bg-accent text-accent-ink'
                                  : 'bg-plate text-ink'
                              }`}
                            >
                              #{rank}
                            </span>
                            <span className="figure text-xs text-ink-2">
                              {formatDisplayNumber(row.displayNumber)}
                            </span>
                          </div>

                          <h3 className="mt-3 text-base text-ink">
                            {row.schoolName}
                          </h3>
                          {row.teamName ? (
                            <p className="mt-0.5 truncate text-xs text-ink-2">
                              {row.teamName}
                            </p>
                          ) : null}
                        </div>

                        <div className="mt-4 border-t border-rule pt-3">
                          <p className="figure text-2xl font-medium text-ink">
                            {votes}
                          </p>
                          <p className="figure text-xs text-ink-2">
                            suara ({ratioPercent}% dari pemuncak)
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Right 60% (~7/12 cols): Rank 4-10 Bar List */}
              <section
                aria-label="Klasemen Peringkat 4 sampai 10"
                className="card flex flex-col p-5 lg:col-span-7"
              >
                <div className="border-b-2 border-ink pb-3">
                  <h2 className="text-xl text-ink">Peringkat 4 sampai 10</h2>
                  <p className="text-sm text-ink-2">
                    Pembaruan real-time perolehan suara sah
                  </p>
                </div>

                {rankFourToTen.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center py-10 text-center">
                    <p className="text-sm text-ink-2">
                      Seluruh kontingen pada kategori ini berada di 3 besar podium.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-3 divide-y divide-rule">
                    {rankFourToTen.map(({ rank, row }) => {
                      const votes = row.totalVotes ?? 0;
                      const scale = Math.max(
                        0.02,
                        Math.min(1, votes / maxVotesInBoard)
                      );
                      const delta = getRankDelta(
                        previousRanks,
                        activeBoard.voteCategoryId,
                        row.contingentId,
                        rank
                      );

                      return (
                        <li key={row.contingentId} className="py-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="figure inline-flex min-w-[36px] items-center justify-center border-2 border-ink bg-paper-2 px-2 py-0.5 text-sm font-medium text-ink">
                                #{rank}
                              </span>
                              <span className="figure text-xs text-muted">
                                {formatDisplayNumber(row.displayNumber)}
                              </span>
                              <span className="truncate text-base font-medium text-ink">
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
                              <span className="figure min-w-[72px] text-right text-base font-medium text-ink">
                                {votes} suara
                              </span>
                            </div>
                          </div>

                          <div
                            aria-hidden="true"
                            className="mt-2 h-2.5 w-full border border-ink bg-paper-2 overflow-hidden"
                          >
                            <div
                              className="h-full w-full origin-left bg-accent transition-transform duration-300 ease-out motion-reduce:transition-none"
                              style={{ transform: `scaleX(${scale})` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </main>

        {/* Footer Ticker (~8%) */}
        <footer className="border-t-[3px] border-ink bg-paper-2 px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-medium text-ink">{activeTickerText}</p>
            <span className="figure shrink-0 text-xs text-ink-2">
              {data.event.isFrozen ? 'MODE BEKU' : 'LIVE'}
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
