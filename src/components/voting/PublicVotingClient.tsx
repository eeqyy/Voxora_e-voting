'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Clock,
  Lock,
  LogIn,
  LogOut,
  MonitorPlay,
  ReceiptText,
  Search,
  Shield,
  Vote,
} from 'lucide-react';
import type {
  PublicContingent,
  PublicLeaderboardPayload,
  VoterUserInfo,
} from '@/lib/public-event-data';
import { createBrowserSupabase } from '@/lib/supabase/client';
import {
  computeVotingCountdown,
  formatDisplayNumber,
  formatRupiah,
} from '@/lib/voting-display';
import type { Division } from '@/types/domain';
import {
  DigitalReceiptModal,
  type LocalPaidReceiptItem,
} from './DigitalReceiptModal';
import { VoteBottomSheet } from './VoteBottomSheet';

export interface PublicVotingClientProps {
  initialData: PublicLeaderboardPayload;
  initialUser: VoterUserInfo | null;
  initialFreeVotedCategoryIds: string[];
}

type SortMode = 'number' | 'votes';

function getInitialDivision(data: PublicLeaderboardPayload): Division {
  const hasSmp = data.voteCategories.some((c) => c.division === 'SMP');
  if (hasSmp) return 'SMP';
  const hasSma = data.voteCategories.some((c) => c.division === 'SMA');
  return hasSma ? 'SMA' : 'SMP';
}

export function PublicVotingClient({
  initialData,
  initialUser,
  initialFreeVotedCategoryIds,
}: PublicVotingClientProps) {
  const [data, setData] = useState<PublicLeaderboardPayload>(initialData);
  const [user, setUser] = useState<VoterUserInfo | null>(initialUser);
  const [freeVotedCategoryIds, setFreeVotedCategoryIds] = useState<string[]>(
    initialFreeVotedCategoryIds
  );
  const [localPaidReceipts, setLocalPaidReceipts] = useState<
    LocalPaidReceiptItem[]
  >([]);

  const [division, setDivision] = useState<Division>(() =>
    getInitialDivision(initialData)
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => {
    const initialDiv = getInitialDivision(initialData);
    return (
      initialData.voteCategories.find((c) => c.division === initialDiv)?.id ?? ''
    );
  });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('number');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeContingent, setActiveContingent] =
    useState<PublicContingent | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(data.event.slug)}/leaderboard`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const latest = (await res.json()) as PublicLeaderboardPayload;
      setData(latest);
    } catch {
      // Keep current snapshot on transient network error
    }
  }, [data.event.slug]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createBrowserSupabase>['channel']> | null =
      null;
    let supabase: ReturnType<typeof createBrowserSupabase> | null = null;

    try {
      supabase = createBrowserSupabase();
      channel = supabase
        .channel(`public-voting-${data.event.id}`)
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
        .subscribe();
    } catch {
      // Browser client env not configured (e.g. unit test without public env)
    }

    return () => {
      if (supabase && channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [data.event.id, refreshLeaderboard]);

  const divisionCategories = useMemo(
    () => data.voteCategories.filter((cat) => cat.division === division),
    [data.voteCategories, division]
  );

  const activeCategory = useMemo(() => {
    return (
      divisionCategories.find((c) => c.id === selectedCategoryId) ??
      divisionCategories[0] ??
      null
    );
  }, [divisionCategories, selectedCategoryId]);

  useEffect(() => {
    if (data.event.isFrozen && sortMode === 'votes') {
      setSortMode('number');
    }
  }, [data.event.isFrozen, sortMode]);

  function handleSelectDivision(nextDivision: Division) {
    setDivision(nextDivision);
    const firstCategory = data.voteCategories.find(
      (cat) => cat.division === nextDivision
    );
    setSelectedCategoryId(firstCategory?.id ?? '');
  }

  async function handleLoginWithGoogle() {
    setAuthError(null);
    try {
      const supabase = createBrowserSupabase();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        `/e/${data.event.slug}`
      )}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) {
        setAuthError(error.message);
      }
    } catch {
      setAuthError('Konfigurasi autentikasi Google belum tersedia.');
    }
  }

  async function handleLogout() {
    try {
      const supabase = createBrowserSupabase();
      await supabase.auth.signOut();
      setUser(null);
      setFreeVotedCategoryIds([]);
    } catch {
      // Ignore if client unavailable
    }
  }

  const countdown = computeVotingCountdown(
    nowMs,
    data.event.votingStartAt,
    data.event.votingEndAt
  );
  const isVotingOpen = countdown.phase === 'OPEN';
  const votingStatusMessage =
    countdown.phase === 'NOT_STARTED'
      ? 'Voting belum dibuka.'
      : countdown.phase === 'ENDED'
        ? 'Waktu voting telah berakhir.'
        : null;

  const activeLeaderboardRows = useMemo(() => {
    if (!activeCategory) return [];
    const board = data.leaderboards.find(
      (l) => l.voteCategoryId === activeCategory.id
    );
    return board?.rows ?? [];
  }, [activeCategory, data.leaderboards]);

  const votesByContingentId = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const row of activeLeaderboardRows) {
      map.set(row.contingentId, row.totalVotes);
    }
    return map;
  }, [activeLeaderboardRows]);

  const filteredContingents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = data.contingents.filter((c) => {
      if (c.division !== division) return false;
      if (!query) return true;
      const numText = String(c.displayNumber);
      const paddedNum = formatDisplayNumber(c.displayNumber).toLowerCase();
      return (
        c.schoolName.toLowerCase().includes(query) ||
        (c.teamName?.toLowerCase().includes(query) ?? false) ||
        (c.originCity?.toLowerCase().includes(query) ?? false) ||
        numText.includes(query) ||
        paddedNum.includes(query)
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'votes' && !data.event.isFrozen) {
        const aVotes = votesByContingentId.get(a.id) ?? 0;
        const bVotes = votesByContingentId.get(b.id) ?? 0;
        if (bVotes !== aVotes) {
          return bVotes - aVotes;
        }
      }
      return a.displayNumber - b.displayNumber;
    });
  }, [
    data.contingents,
    data.event.isFrozen,
    division,
    searchQuery,
    sortMode,
    votesByContingentId,
  ]);

  function handleVoteSuccess(result: {
    mode: 'free' | 'qris';
    categoryId: string;
    paidReceipt?: LocalPaidReceiptItem;
  }) {
    if (result.mode === 'free') {
      setFreeVotedCategoryIds((prev) =>
        prev.includes(result.categoryId) ? prev : [...prev, result.categoryId]
      );
    }
    if (result.paidReceipt) {
      setLocalPaidReceipts((prev) => [result.paidReceipt!, ...prev]);
    }
    void refreshLeaderboard();
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-[200] border-b-[3px] border-ink bg-paper-2">
        <div className="container py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex min-h-[28px] items-center gap-1.5 border-2 border-ink bg-plate px-2.5 py-0.5 text-xs font-medium text-ink">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="figure">
                    {countdown.phase === 'OPEN'
                      ? `Sisa ${countdown.formattedRemaining}`
                      : countdown.phase === 'NOT_STARTED'
                        ? `Buka dalam ${countdown.formattedRemaining}`
                        : 'Voting Ditutup'}
                  </span>
                </span>
                {data.event.isFrozen ? (
                  <span className="inline-flex min-h-[28px] items-center gap-1 border-2 border-ink bg-paper px-2.5 py-0.5 text-xs font-medium text-ink">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Freeze Mode</span>
                  </span>
                ) : null}
              </div>
              <h1 className="mt-1.5 truncate text-xl text-ink sm:text-2xl">
                {data.event.name}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReceiptModalOpen(true)}
                className="btn btn--secondary min-h-[44px] px-3 py-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Bukti Pilih</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn btn--secondary min-h-[44px] px-3 py-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                  title={user.email ?? undefined}
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="max-w-[140px] truncate">
                    {user.fullName || user.email || 'Keluar'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleLoginWithGoogle}
                  className="btn btn--primary min-h-[44px] px-3 py-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                >
                  <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Masuk Google</span>
                </button>
              )}
            </div>
          </div>

          {authError ? (
            <p role="alert" className="mt-2 text-xs text-error">
              {authError}
            </p>
          ) : null}
        </div>
      </header>

      <main className="container py-5 space-y-5">
        {data.event.isFrozen ? (
          <div
            role="status"
            className="border-2 border-ink bg-plate p-4 text-sm text-ink"
          >
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
              <p>
                Perolehan suara sementara sedang dikunci menjelang pengumuman. Anda
                tetap dapat mengirimkan suara gratis maupun dukungan QRIS sampai batas
                waktu berakhir.
              </p>
            </div>
          </div>
        ) : null}

        <section
          aria-label="Filter jenjang dan kategori"
          className="space-y-3 border-b-2 border-ink pb-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 border-2 border-ink bg-paper-2">
              {(['SMP', 'SMA'] as const).map((divOption) => (
                <button
                  key={divOption}
                  type="button"
                  onClick={() => handleSelectDivision(divOption)}
                  className={`min-h-[44px] min-w-[88px] px-4 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                    division === divOption
                      ? 'bg-accent text-accent-ink'
                      : 'bg-paper-2 text-ink hover:bg-paper-3'
                  }`}
                >
                  Jenjang {divOption}
                </button>
              ))}
            </div>

            <Link
              href={`/leaderboard/${data.event.slug}`}
              className="btn btn--secondary min-h-[44px] px-3 py-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
            >
              <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Layar Panggung</span>
            </Link>
          </div>

          <div
            role="tablist"
            aria-label={`Kategori voting ${division}`}
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {divisionCategories.length === 0 ? (
              <p className="text-sm text-ink-2">
                Belum ada kategori voting untuk jenjang {division}.
              </p>
            ) : (
              divisionCategories.map((cat) => {
                const isSelected = activeCategory?.id === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`min-h-[44px] shrink-0 border-2 border-ink px-4 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                      isSelected
                        ? 'bg-ink text-plate-ink'
                        : 'bg-plate text-ink hover:bg-paper-2'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari sekolah, tim, atau nomor urut..."
                aria-label="Cari kontingen"
                className="min-h-[44px] w-full border-2 border-ink bg-paper-2 pr-3 pl-9 text-base text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSortMode('number')}
                className={`inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                  sortMode === 'number'
                    ? 'bg-ink text-plate-ink'
                    : 'bg-paper-2 text-ink hover:bg-paper-3'
                }`}
              >
                <ArrowUpNarrowWide className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nomor Urut</span>
              </button>

              <button
                type="button"
                disabled={data.event.isFrozen}
                onClick={() => setSortMode('votes')}
                className={`inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                  sortMode === 'votes' && !data.event.isFrozen
                    ? 'bg-ink text-plate-ink'
                    : 'bg-paper-2 text-ink hover:bg-paper-3'
                }`}
              >
                <ArrowDownWideNarrow className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Suara Terbanyak</span>
              </button>
            </div>
          </div>
        </section>

        <section aria-label={`Daftar kontingen ${division}`}>
          {filteredContingents.length === 0 ? (
            <div className="card p-6 text-center">
              <p className="text-base text-ink-2">
                Tidak ada kontingen {division} yang cocok dengan pencarian Anda.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(3,minmax(0,1fr))]">
              {filteredContingents.map((contingent) => {
                const voteCount = votesByContingentId.get(contingent.id) ?? 0;

                return (
                  <article
                    key={contingent.id}
                    className="card flex flex-col justify-between p-4"
                  >
                    <div>
                      <div
                        data-slot
                        className="aspect-[4/3] w-full border-2 border-ink bg-paper-2"
                      >
                        {contingent.photoUrl ? (
                          <img
                            src={contingent.photoUrl}
                            alt={`Foto kontingen ${contingent.schoolName}`}
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-ink-2">
                            <Shield className="h-8 w-8" aria-hidden="true" />
                            <span className="figure text-2xl font-medium text-ink">
                              {formatDisplayNumber(contingent.displayNumber)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="figure border-2 border-ink bg-paper-2 px-2 py-0.5 text-sm font-medium text-ink">
                          {formatDisplayNumber(contingent.displayNumber)}
                        </span>
                        <span className="border border-ink bg-paper px-2 py-0.5 text-xs font-medium text-ink-2">
                          {contingent.division}
                        </span>
                      </div>

                      <h2 className="mt-2.5 text-lg text-ink">
                        {contingent.schoolName}
                      </h2>
                      {contingent.teamName || contingent.originCity ? (
                        <p className="mt-1 text-sm text-ink-2">
                          {[contingent.teamName, contingent.originCity]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 space-y-3 border-t border-rule pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-ink-2">
                          Perolehan Suara
                        </span>
                        {data.event.isFrozen ? (
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Suara dikunci</span>
                          </span>
                        ) : (
                          <span className="figure text-lg font-medium text-ink">
                            {voteCount ?? 0} suara
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!isVotingOpen || !activeCategory}
                        onClick={() => setActiveContingent(contingent)}
                        className="btn btn--primary min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                      >
                        <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>VOTE</span>
                      </button>

                      {data.event.freeVoteEnabled || data.event.paidVoteEnabled ? (
                        <p className="figure text-center text-xs text-muted">
                          {[
                            data.event.freeVoteEnabled ? 'Gratis 1x Google' : null,
                            data.event.paidVoteEnabled
                              ? `QRIS ${formatRupiah(data.event.votePrice)}/suara`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <VoteBottomSheet
        isOpen={Boolean(activeContingent && activeCategory)}
        onClose={() => setActiveContingent(null)}
        event={data.event}
        category={activeCategory}
        contingent={activeContingent}
        user={user}
        hasUsedFreeVoteInCategory={Boolean(
          activeCategory && freeVotedCategoryIds.includes(activeCategory.id)
        )}
        isVotingOpen={isVotingOpen}
        votingStatusMessage={votingStatusMessage}
        onLoginWithGoogle={handleLoginWithGoogle}
        onVoteSuccess={handleVoteSuccess}
        onOpenReceipt={() => {
          setActiveContingent(null);
          setReceiptModalOpen(true);
        }}
      />

      <DigitalReceiptModal
        isOpen={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        eventId={data.event.id}
        eventName={data.event.name}
        user={user}
        categories={data.voteCategories}
        contingents={data.contingents}
        localPaidReceipts={localPaidReceipts}
        onLoginWithGoogle={handleLoginWithGoogle}
      />
    </div>
  );
}
