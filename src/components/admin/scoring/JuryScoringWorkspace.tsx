'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ClipboardCheck, Lock, RefreshCw, Trophy } from 'lucide-react';
import { JurySlotForm } from './JurySlotForm';
import { JuryRankingsView } from './JuryRankingsView';
import type { DivisionRankingsResult } from '@/lib/scoring';
import type {
  Contingent,
  ContingentPenalty,
  Division,
  EventConfig,
  JuryCategory,
  JuryScore,
} from '@/types/domain';

type WorkspaceTab = 'input' | 'rankings';

export interface ScoringApiResponse {
  events: EventConfig[];
  event: EventConfig | null;
  division: Division;
  categories: JuryCategory[];
  contingents: Contingent[];
  scores: JuryScore[];
  penalties: ContingentPenalty[];
  rankings: DivisionRankingsResult;
}

interface JuryScoringWorkspaceProps {
  adminDisplayName: string;
  initialEventId: string | null;
  initialDivision: Division;
  initialTab: WorkspaceTab;
}

function parseDivisionParam(value: string | null, fallback: Division): Division {
  if (value === 'SMP' || value === 'SMA') {
    return value;
  }
  return fallback;
}

function parseTabParam(value: string | null, fallback: WorkspaceTab): WorkspaceTab {
  if (value === 'input' || value === 'rankings') {
    return value;
  }
  return fallback;
}

export function JuryScoringWorkspace({
  adminDisplayName,
  initialEventId,
  initialDivision,
  initialTab,
}: JuryScoringWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeEventId = searchParams.get('eventId') ?? initialEventId;
  const activeDivision = parseDivisionParam(searchParams.get('division'), initialDivision);
  const activeTab = parseTabParam(searchParams.get('tab'), initialTab);

  const [data, setData] = useState<ScoringApiResponse | null>(null);
  const [loadedScope, setLoadedScope] = useState<{
    eventId: string | null;
    division: Division;
  } | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isScopeAligned =
    loadedScope !== null &&
    loadedScope.division === activeDivision &&
    (activeEventId === null || loadedScope.eventId === activeEventId);

  const updateUrlParams = useCallback(
    (updates: { eventId?: string | null; division?: Division; tab?: WorkspaceTab }) => {
      const next = new URLSearchParams(searchParams.toString());

      if (updates.eventId !== undefined) {
        if (updates.eventId) {
          next.set('eventId', updates.eventId);
        } else {
          next.delete('eventId');
        }
      }
      if (updates.division !== undefined) {
        next.set('division', updates.division);
      }
      if (updates.tab !== undefined) {
        next.set('tab', updates.tab);
      }

      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const triggerReload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadScoringData() {
      if (!isScopeAligned) {
        setStatus('loading');
        setData(null);
      } else {
        setStatus((prev) => (prev === 'ready' && data ? 'ready' : 'loading'));
      }
      setErrorMessage(null);

      try {
        const params = new URLSearchParams();
        if (activeEventId) {
          params.set('eventId', activeEventId);
        }
        params.set('division', activeDivision);

        const response = await fetch(`/api/admin/scoring?${params.toString()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload) {
          const message =
            payload?.error ?? `Gagal memuat data penilaian (HTTP ${response.status}).`;
          setErrorMessage(message);
          setStatus('error');
          return;
        }

        const typedPayload = payload as ScoringApiResponse;
        setData(typedPayload);
        setLoadedScope({
          eventId: typedPayload.event?.id ?? activeEventId,
          division: activeDivision,
        });
        setStatus('ready');

        if (!activeEventId && typedPayload.event?.id) {
          updateUrlParams({
            eventId: typedPayload.event.id,
            division: activeDivision,
            tab: activeTab,
          });
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        setErrorMessage('Koneksi ke server terputus saat memuat data penilaian.');
        setStatus('error');
      }
    }

    loadScoringData();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEventId, activeDivision, reloadNonce]);

  const effectiveStatus: 'loading' | 'error' | 'ready' =
    !isScopeAligned && status === 'ready' ? 'loading' : status;
  const scopedData = isScopeAligned ? data : null;
  const currentEvent = scopedData?.event ?? null;
  const eventsList = scopedData?.events ?? data?.events ?? [];

  return (
    <div className="min-h-dvh bg-paper text-ink pb-12">
      <header className="sticky top-0 z-20 border-b-[3px] border-ink bg-paper-2 px-4 py-3">
        <div className="mx-auto max-w-4xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-2">
                Panitia: {adminDisplayName}
              </p>
              <h1 className="text-xl sm:text-2xl text-ink">
                Penilaian Dewan Juri
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {currentEvent?.is_jury_locked ? (
                <span className="inline-flex min-h-[36px] items-center gap-1.5 border-2 border-ink bg-paper px-2.5 py-1 text-xs font-medium text-ink">
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Terkunci</span>
                </span>
              ) : null}

              <button
                type="button"
                onClick={triggerReload}
                disabled={effectiveStatus === 'loading'}
                aria-label="Muat ulang data penilaian"
                className="btn btn--secondary min-h-[44px] min-w-[44px] px-3 text-xs normal-case hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
              >
                <RefreshCw
                  className={`h-4 w-4 ${effectiveStatus === 'loading' ? 'motion-safe:animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Muat Ulang</span>
              </button>
            </div>
          </div>

          {eventsList.length > 0 ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <label htmlFor="event-selector" className="sr-only">
                  Pilih Event
                </label>
                <select
                  id="event-selector"
                  value={currentEvent?.id ?? ''}
                  onChange={(e) =>
                    updateUrlParams({
                      eventId: e.target.value || null,
                      division: activeDivision,
                      tab: activeTab,
                    })
                  }
                  className="min-h-[44px] w-full border-2 border-ink bg-plate px-3 py-2 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                >
                  {eventsList.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} {ev.is_active ? '(Aktif)' : '(Arsip)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-5">
        {/* Division Switcher & Main Workspace Tabs */}
        <section aria-label="Navigasi divisi dan mode kerja" className="space-y-3">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pilih Divisi">
            {(['SMP', 'SMA'] as const).map((div) => {
              const isSelected = activeDivision === div;
              return (
                <button
                  key={div}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => updateUrlParams({ division: div })}
                  className={`min-h-[44px] border-2 border-ink px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                    isSelected
                      ? 'bg-accent text-accent-ink shadow-[0_3px_0_var(--color-accent-deep)]'
                      : 'bg-paper-2 text-ink hover:bg-paper-3'
                  }`}
                >
                  Divisi {div}
                </button>
              );
            })}
          </div>

          <div
            role="tablist"
            aria-label="Mode Penilaian Juri"
            className="grid grid-cols-2 gap-2 border-b-2 border-ink pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'input'}
              onClick={() => updateUrlParams({ tab: 'input' })}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
                activeTab === 'input'
                  ? 'bg-ink text-plate-ink'
                  : 'bg-plate text-ink hover:bg-paper-2'
              }`}
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Input Nilai</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rankings'}
              onClick={() => updateUrlParams({ tab: 'rankings' })}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
                activeTab === 'rankings'
                  ? 'bg-ink text-plate-ink'
                  : 'bg-plate text-ink hover:bg-paper-2'
              }`}
            >
              <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Peringkat &amp; Penalti</span>
            </button>
          </div>
        </section>

        {/* State 1: Loading Skeleton */}
        {effectiveStatus === 'loading' ? (
          <section aria-label="Memuat data penilaian" className="space-y-4">
            <div className="card p-5 space-y-4">
              <div className="h-5 w-44 motion-safe:animate-pulse bg-paper-2" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="h-12 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
                <div className="h-12 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
                <div className="h-12 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
                <div className="h-12 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
              </div>
              <div className="space-y-3 pt-2">
                <div className="h-14 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
                <div className="h-14 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
                <div className="h-14 motion-safe:animate-pulse border-2 border-rule bg-paper-2" />
              </div>
            </div>
          </section>
        ) : null}

        {/* State 2: Error */}
        {effectiveStatus === 'error' ? (
          <section
            role="alert"
            className="card border-error p-6 space-y-4"
            aria-labelledby="scoring-error-title"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="h-6 w-6 shrink-0 text-error mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 id="scoring-error-title" className="text-lg text-ink">
                  Gagal Memuat Data Penilaian
                </h2>
                <p className="text-sm text-ink-2">
                  {errorMessage ?? 'Terjadi gangguan saat mengambil data dari server.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={triggerReload}
              className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
            >
              Coba Lagi
            </button>
          </section>
        ) : null}

        {/* State 3a: Empty - No Event */}
        {effectiveStatus === 'ready' && scopedData && !currentEvent ? (
          <section className="card p-6 space-y-4" aria-labelledby="no-event-title">
            <h2 id="no-event-title" className="text-lg text-ink">
              Belum Ada Event Terdaftar
            </h2>
            <p className="text-sm text-ink-2">
              Buat event lomba dan kategori penilaian terlebih dahulu sebelum memasukkan
              nilai dewan juri.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={triggerReload}
                className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Periksa Ulang
              </button>
              <Link
                href="/"
                className="btn btn--secondary min-h-[44px] normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Halaman Voting Publik
              </Link>
            </div>
          </section>
        ) : null}

        {/* State 3b: Empty - No Contingents in Division */}
        {effectiveStatus === 'ready' && scopedData && currentEvent && scopedData.contingents.length === 0 ? (
          <section className="card p-6 space-y-4" aria-labelledby="no-contingent-title">
            <h2 id="no-contingent-title" className="text-lg text-ink">
              Belum Ada Pasukan Divisi {activeDivision}
            </h2>
            <p className="text-sm text-ink-2">
              Pasukan untuk divisi {activeDivision} pada event {currentEvent.name} belum
              tersedia. Pilih divisi lain atau tambahkan kontingen melalui manajemen event.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  updateUrlParams({
                    division: activeDivision === 'SMP' ? 'SMA' : 'SMP',
                  })
                }
                className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Lihat Divisi {activeDivision === 'SMP' ? 'SMA' : 'SMP'}
              </button>
              <button
                type="button"
                onClick={triggerReload}
                className="btn btn--secondary min-h-[44px] normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Muat Ulang
              </button>
            </div>
          </section>
        ) : null}

        {/* State 4: Full Workspace */}
        {effectiveStatus === 'ready' && scopedData && currentEvent && scopedData.contingents.length > 0 ? (
          <div className="space-y-5">
            {currentEvent.is_jury_locked ? (
              <div
                role="status"
                className="flex items-start gap-3 border-2 border-ink bg-paper-2 px-4 py-3 text-sm text-ink"
              >
                <Lock className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium">
                    Penilaian juri sedang dikunci untuk event ini.
                  </p>
                  <p className="text-ink-2">
                    Input nilai dan perubahan penalti dinonaktifkan sampai kunci juri
                    dibuka kembali.
                  </p>
                </div>
              </div>
            ) : null}

            {activeTab === 'input' ? (
              <JurySlotForm
                event={currentEvent}
                division={activeDivision}
                categories={scopedData.categories}
                contingents={scopedData.contingents}
                scores={scopedData.scores}
                onScoreSaved={triggerReload}
              />
            ) : (
              <JuryRankingsView
                event={currentEvent}
                division={activeDivision}
                categories={scopedData.categories}
                contingents={scopedData.contingents}
                penalties={scopedData.penalties}
                rankings={scopedData.rankings}
                onPenaltyChanged={triggerReload}
              />
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
