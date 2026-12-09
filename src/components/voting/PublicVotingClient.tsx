'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpNarrowWide,
  Award,
  Clock,
  Lock,
  LogIn,
  LogOut,
  MonitorPlay,
  ReceiptText,
  Search,
  Vote,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { FormationCrest } from '@/components/ui/FormationCrest';
import { ScrollReveal } from '@/components/ui/ScrollReveal';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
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
  const [highlightedContingentId, setHighlightedContingentId] = useState<string | null>(
    null
  );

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

  const rankedStats = useMemo(() => {
    if (data.event.isFrozen) {
      return {
        totalCategoryVotes: 0,
        maxVotes: 0,
        rankByContingentId: new Map<string, number>(),
        topThree: [],
      };
    }

    const sorted = [...activeLeaderboardRows].sort((a, b) => {
      const diff = (b.totalVotes ?? 0) - (a.totalVotes ?? 0);
      if (diff !== 0) return diff;
      return a.displayNumber - b.displayNumber;
    });

    const totalCategoryVotes = sorted.reduce(
      (acc, item) => acc + Math.max(0, item.totalVotes ?? 0),
      0
    );
    const maxVotes = sorted.reduce(
      (acc, item) => Math.max(acc, item.totalVotes ?? 0),
      0
    );

    const rankByContingentId = new Map<string, number>();
    sorted.forEach((row, idx) => {
      if ((row.totalVotes ?? 0) > 0) {
        rankByContingentId.set(row.contingentId, idx + 1);
      }
    });

    return {
      totalCategoryVotes,
      maxVotes,
      rankByContingentId,
      topThree: sorted.slice(0, 3),
    };
  }, [activeLeaderboardRows, data.event.isFrozen]);

  const divisionCountMap = useMemo(() => {
    let smp = 0;
    let sma = 0;
    for (const item of data.contingents) {
      if (item.division === 'SMP') smp += 1;
      if (item.division === 'SMA') sma += 1;
    }
    return { SMP: smp, SMA: sma };
  }, [data.contingents]);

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

  function handleFocusContingent(contingentId: string) {
    setSearchQuery('');
    setHighlightedContingentId(contingentId);
    window.setTimeout(() => {
      const el = document.getElementById(`contingent-card-${contingentId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 40);
    window.setTimeout(() => {
      setHighlightedContingentId((prev) => (prev === contingentId ? null : prev));
    }, 2400);
  }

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

  const receiptBadgeCount = freeVotedCategoryIds.length + localPaidReceipts.length;

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      {/* Sticky Scorebug Header (single frosted HUD, R-10) */}
      <header className="scorebug-hud sticky top-0 z-[200]">
        <div className="container py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/"
                aria-label="Kembali ke beranda portal"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-rule bg-plate text-ink transition-all duration-[160ms] hover:border-accent hover:bg-paper-2 active:translate-y-[1px]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>

              <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-rule bg-white text-[#014AAD] shadow-xs sm:flex">
                <BrandLogo className="h-5 w-auto" />
              </span>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex min-h-[26px] items-center gap-1.5 rounded-[7px] px-2.5 py-0.5 text-xs font-bold ${
                      countdown.phase === 'OPEN'
                        ? 'bg-accent text-accent-ink'
                        : 'bg-paper-3 text-ink'
                    }`}
                  >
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
                    <span className="inline-flex min-h-[26px] items-center gap-1 rounded-[7px] border border-sky-bright/35 bg-sky-surface px-2.5 py-0.5 text-xs font-bold text-sky">
                      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Freeze Mode</span>
                    </span>
                  ) : null}
                </div>
                <h1 className="mt-1 truncate text-lg font-extrabold tracking-tight text-ink sm:text-2xl">
                  {data.event.name}
                </h1>
              </div>
            </div>

            <nav aria-label="Aksi pemilih" className="flex flex-wrap items-center gap-2">
              <ThemeToggle compact />

              <button
                type="button"
                onClick={() => setReceiptModalOpen(true)}
                className="btn btn--secondary px-3 py-2"
              >
                <ReceiptText className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>Bukti Pilih</span>
                {receiptBadgeCount > 0 ? (
                  <span className="figure inline-flex min-w-[20px] items-center justify-center rounded-[5px] bg-accent px-1.5 py-0.5 text-xs font-extrabold text-accent-ink">
                    {receiptBadgeCount}
                  </span>
                ) : null}
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn btn--secondary px-3 py-2"
                  title={user.email ?? undefined}
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="max-w-[132px] truncate">
                    {user.fullName || user.email || 'Keluar'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleLoginWithGoogle}
                  className="btn btn--primary px-3.5 py-2"
                >
                  <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Masuk Google</span>
                </button>
              )}
            </nav>
          </div>

          {authError ? (
            <p role="alert" className="mt-2 text-xs font-medium text-error">
              {authError}
            </p>
          ) : null}
        </div>
      </header>

      {/* Pure Cobalt Arena Control Deck */}
      <div className="arena-hero border-b border-[#60A5FA]/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-14 select-none text-[#7DD3FC] opacity-[0.1]"
        >
          <BrandLogo className="h-[220px] w-auto" />
        </div>

        <div className="container relative z-10 py-5 sm:py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex max-w-full flex-wrap rounded-[12px] border border-[#93C5FA]/25 bg-[#020B1F]/75 p-1">
              {(['SMP', 'SMA'] as const).map((divOption) => {
                const isActive = division === divOption;
                return (
                  <button
                    key={divOption}
                    type="button"
                    onClick={() => handleSelectDivision(divOption)}
                    className={`inline-flex min-h-[44px] min-w-[126px] flex-1 items-center justify-center gap-2 rounded-[9px] px-4 py-2 text-sm font-extrabold transition-all duration-[160ms] active:scale-[0.99] sm:flex-none ${
                      isActive
                        ? 'bg-[#014AAD] text-white shadow-sm ring-1 ring-[#60A5FA]/45'
                        : 'text-blue-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span>Jenjang {divOption}</span>
                    <span
                      className={`figure rounded-[5px] px-1.5 py-0.5 text-xs ${
                        isActive ? 'bg-white/20 text-white' : 'bg-white/10 text-blue-200'
                      }`}
                    >
                      {divisionCountMap[divOption]}
                    </span>
                  </button>
                );
              })}
            </div>

            <Link
              href={`/leaderboard/${data.event.slug}`}
              className="btn min-h-[44px] border border-white/30 bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20"
            >
              <MonitorPlay className="h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
              <span>Layar Panggung</span>
            </Link>
          </div>

          <div
            role="tablist"
            aria-label={`Kategori voting ${division}`}
            className="mt-4 flex gap-2 overflow-x-auto pb-1"
          >
            {divisionCategories.length === 0 ? (
              <p className="text-sm text-blue-100">
                Belum ada kategori voting untuk jenjang {division}.
              </p>
            ) : (
              divisionCategories.map((cat) => {
                const isSelected = activeCategory?.id === cat.id;
                const usedFreeInCat = freeVotedCategoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[10px] px-4 py-2 text-sm font-bold transition-all duration-[160ms] active:translate-y-[1px] ${
                      isSelected
                        ? 'bg-white text-[#014AAD] shadow-md'
                        : 'border border-white/20 bg-white/10 text-blue-100 hover:bg-white/20 hover:text-white'
                    }`}
                  >
                    <span>{cat.name}</span>
                    {usedFreeInCat ? (
                      <span
                        className="h-2.5 w-2.5 rounded-full bg-[#34D399]"
                        title="Suara gratis sudah digunakan pada kategori ini"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <main className="container flex-1 space-y-7 py-7 sm:py-9">
        {data.event.isFrozen ? (
          <div
            role="status"
            className="card border-sky-bright/45 bg-sky-surface/45 p-4 text-sm text-ink sm:p-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-sky-surface text-sky">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="font-extrabold text-ink">Freeze Mode Menjelang Pengumuman</p>
                <p className="mt-0.5 leading-relaxed text-ink-2">
                  Perolehan suara sementara sedang dikunci menjelang pengumuman. Anda
                  tetap dapat mengirimkan dukungan suara sampai batas waktu berakhir.
                </p>
              </div>
            </div>
          </div>
        ) : rankedStats.topThree.length > 0 ? (
          /* Live Top-3 Standings Telemetry Strip (Pure Cobalt-Ice, Zero Gold) */
          <section
            aria-label="Puncak klasemen sementara kategori aktif"
            className="card p-4 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3.5">
              <div className="flex items-center gap-2.5">
                <Award className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-extrabold text-ink sm:text-lg">
                  Puncak Klasemen Sementara · {activeCategory?.name}
                </h2>
              </div>
              <span className="figure rounded-[7px] bg-accent-soft px-3 py-1 text-xs font-extrabold text-accent">
                Total Kategori: {rankedStats.totalCategoryVotes} suara
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {rankedStats.topThree.map((row, idx) => {
                const votes = row.totalVotes ?? 0;
                const sharePct =
                  rankedStats.totalCategoryVotes > 0
                    ? Math.round((votes / rankedStats.totalCategoryVotes) * 100)
                    : 0;
                const barRatio =
                  rankedStats.maxVotes > 0 ? Math.max(0.06, votes / rankedStats.maxVotes) : 0;

                const rankBadgeStyle =
                  idx === 0
                    ? 'bg-accent text-accent-ink'
                    : idx === 1
                      ? 'bg-sky-surface text-sky border border-sky-bright/35'
                      : 'bg-paper-2 text-ink-2 border border-rule';

                return (
                  <button
                    key={row.contingentId}
                    type="button"
                    onClick={() => handleFocusContingent(row.contingentId)}
                    className={`group flex flex-col justify-between rounded-[14px] border p-4 text-left transition-all duration-[180ms] hover:-translate-y-0.5 hover:border-accent active:translate-y-0 ${
                      idx === 0
                        ? 'border-accent/45 bg-accent-soft/35'
                        : 'border-rule bg-paper hover:bg-paper-2/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`figure inline-flex items-center rounded-[6px] px-2.5 py-0.5 text-[11px] font-extrabold ${rankBadgeStyle}`}
                      >
                        PERINGKAT #{idx + 1}
                      </span>
                      <span className="figure text-xs font-bold text-muted">
                        {sharePct}% porsi
                      </span>
                    </div>

                    <p className="mt-2.5 truncate text-base font-extrabold text-ink group-hover:text-accent">
                      {`${formatDisplayNumber(row.displayNumber)} · ${row.schoolName}`}
                    </p>

                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-paper-3">
                      <div
                        className={`h-full origin-left rounded-full transition-transform duration-300 ${
                          idx === 0 ? 'bg-sky-bright' : 'bg-accent'
                        }`}
                        style={{ transform: `scaleX(${barRatio})` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Search & Sort Controls */}
        <section aria-label="Pencarian dan urutan kontingen">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama sekolah, tim, kota, atau nomor urut..."
                aria-label="Cari kontingen"
                className="min-h-[46px] w-full rounded-[10px] border border-rule bg-plate pr-10 pl-10 text-sm text-ink transition-colors placeholder:text-muted focus:border-accent"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Bersihkan kata kunci pencarian"
                  className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-paper-2 hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={() => setSortMode('number')}
                className={`inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] border px-3.5 py-2 text-sm font-bold transition-all duration-[160ms] active:translate-y-[1px] ${
                  sortMode === 'number'
                    ? 'border-accent bg-accent text-accent-ink shadow-xs'
                    : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
                }`}
              >
                <ArrowUpNarrowWide className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nomor Urut</span>
              </button>

              <button
                type="button"
                disabled={data.event.isFrozen}
                onClick={() => setSortMode('votes')}
                className={`inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] border px-3.5 py-2 text-sm font-bold transition-all duration-[160ms] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-50 ${
                  sortMode === 'votes' && !data.event.isFrozen
                    ? 'border-accent bg-accent text-accent-ink shadow-xs'
                    : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
                }`}
              >
                <ArrowDownWideNarrow className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Suara Terbanyak</span>
              </button>
            </div>
          </div>
        </section>

        {/* Contingent Grid */}
        <section aria-label={`Daftar kontingen ${division}`}>
          {filteredContingents.length === 0 ? (
            <div className="card p-8 text-center">
              <p className="text-base font-bold text-ink">
                Tidak ada kontingen {division} yang cocok dengan pencarian Anda.
              </p>
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="btn btn--secondary mt-4"
                >
                  Reset Pencarian
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(3,minmax(0,1fr))]">
              {filteredContingents.map((contingent, idx) => {
                const voteCount = votesByContingentId.get(contingent.id) ?? 0;
                const rank = rankedStats.rankByContingentId.get(contingent.id) ?? null;
                const sharePct =
                  !data.event.isFrozen && rankedStats.totalCategoryVotes > 0
                    ? Math.round(((voteCount ?? 0) / rankedStats.totalCategoryVotes) * 100)
                    : 0;
                const barRatio =
                  !data.event.isFrozen && rankedStats.maxVotes > 0 && (voteCount ?? 0) > 0
                    ? Math.max(0.05, (voteCount ?? 0) / rankedStats.maxVotes)
                    : 0;
                const isHighlighted = highlightedContingentId === contingent.id;

                return (
                  <ScrollReveal key={contingent.id} delayMs={Math.min((idx % 6) * 45, 180)}>
                    <SpotlightCard
                      as="article"
                      id={`contingent-card-${contingent.id}`}
                      className={`h-full p-4 sm:p-5 ${
                        isHighlighted ? 'ring-2 ring-accent' : ''
                      } ${!data.event.isFrozen && rank === 1 ? 'border-sky-bright/70' : ''}`}
                    >
                      <div className="flex flex-1 flex-col justify-between">
                        <div>
                          <div
                            data-slot
                            className="relative aspect-[4/3] w-full overflow-hidden rounded-[12px] border border-rule bg-paper-2"
                          >
                            {contingent.photoUrl ? (
                              <img
                                src={contingent.photoUrl}
                                alt={`Foto kontingen ${contingent.schoolName}`}
                                width={640}
                                height={480}
                                className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                              />
                            ) : (
                              <FormationCrest
                                displayNumber={contingent.displayNumber}
                                division={contingent.division}
                                schoolName={contingent.schoolName}
                                size="lg"
                              />
                            )}

                            {!data.event.isFrozen && rank !== null && rank <= 3 ? (
                              <span
                                data-keep
                                className={`figure absolute top-2.5 right-2.5 z-10 rounded-[7px] px-2.5 py-1 text-[11px] font-extrabold shadow-md ${
                                  rank === 1
                                    ? 'bg-[#014AAD] text-white ring-1 ring-white/40'
                                    : rank === 2
                                      ? 'bg-[#0284C7] text-white ring-1 ring-white/30'
                                      : 'bg-white/95 text-[#06152D] ring-1 ring-[#014AAD]/25'
                                }`}
                              >
                                #{rank} UNGGUL
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2">
                            <span className="bib-plate px-2.5 py-0.5 text-sm">
                              {formatDisplayNumber(contingent.displayNumber)}
                            </span>
                            <span className="rounded-[6px] border border-rule bg-paper-2 px-2.5 py-0.5 text-xs font-bold text-ink-2">
                              Jenjang {contingent.division}
                            </span>
                          </div>

                          <h3 className="mt-2.5 text-lg font-extrabold text-ink">
                            {contingent.schoolName}
                          </h3>
                          {contingent.teamName || contingent.originCity ? (
                            <p className="mt-1 text-sm font-medium text-ink-2">
                              {[contingent.teamName, contingent.originCity]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          ) : null}
                        </div>

                        <div className="mt-4 space-y-3 border-t border-rule pt-3.5">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-muted">
                                Perolehan Suara
                              </span>
                              {data.event.isFrozen ? (
                                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-sky">
                                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>Suara dikunci</span>
                                </span>
                              ) : (
                                <div className="flex items-baseline gap-1.5">
                                  <span className="figure text-lg font-extrabold text-ink">
                                    {voteCount ?? 0} suara
                                  </span>
                                  {rankedStats.totalCategoryVotes > 0 ? (
                                    <span className="figure text-xs font-bold text-muted">
                                      ({sharePct}%)
                                    </span>
                                  ) : null}
                                </div>
                              )}
                            </div>

                            {!data.event.isFrozen ? (
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-paper-2">
                                <div
                                  className={`h-full origin-left rounded-full transition-transform duration-300 ${
                                    rank === 1 ? 'bg-sky-bright' : 'bg-accent'
                                  }`}
                                  style={{ transform: `scaleX(${barRatio})` }}
                                />
                              </div>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            disabled={!isVotingOpen || !activeCategory}
                            onClick={() => setActiveContingent(contingent)}
                            className="btn btn--primary font-chunky min-h-[46px] w-full text-sm font-extrabold tracking-tight"
                          >
                            <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>VOTE</span>
                          </button>

                          {data.event.freeVoteEnabled || data.event.paidVoteEnabled ? (
                            <p className="num text-center text-xs font-semibold text-muted">
                              {[
                                data.event.freeVoteEnabled ? 'Gratis 1x Google' : null,
                                data.event.paidVoteEnabled
                                  ? `QRIS ${formatRupiah(data.event.votePrice)}/suara`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </SpotlightCard>
                  </ScrollReveal>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-rule bg-plate py-6">
        <div className="container flex flex-col items-start justify-between gap-4 text-xs text-muted sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-9 shrink-0 items-center justify-center rounded-[8px] border border-rule bg-white text-[#014AAD]">
              <BrandLogo className="h-4 w-auto" />
            </span>
            <span className="font-semibold text-ink">
              {data.event.name} · Portal Voting Resmi
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-bold text-ink-2">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-[8px] px-2.5 hover:bg-paper-2 hover:text-accent"
            >
              Beranda
            </Link>
            <Link
              href={`/leaderboard/${data.event.slug}`}
              className="inline-flex min-h-[44px] items-center rounded-[8px] px-2.5 hover:bg-paper-2 hover:text-accent"
            >
              Layar Panggung
            </Link>
          </div>
        </div>
      </footer>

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
