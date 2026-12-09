'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ClipboardCheck, Lock, Trophy } from 'lucide-react';
import { AdminNavBar } from '../AdminNavBar';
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

    void loadScoringData();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEventId, activeDivision, reloadNonce]);

  const effectiveStatus: 'loading' | 'error' | 'ready' =
    !isScopeAligned && status === 'ready' ? 'loading' : status;
  const scopedData = isScopeAligned ? data : null;
  const currentEvent = scopedData?.event ?? null;
  const eventsList = scopedData?.events ?? data?.events ?? [];

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <AdminNavBar
        adminDisplayName={adminDisplayName}
        title="Penilaian Dewan Juri"
        activeRoute="scoring"
        events={eventsList}
        selectedEvent={currentEvent}
        onSelectEvent={(eventId) =>
          updateUrlParams({
            eventId: eventId || null,
            division: activeDivision,
            tab: activeTab,
          })
        }
        onRefresh={triggerReload}
        isRefreshing={effectiveStatus === 'loading'}
        statusBadge={
          currentEvent?.is_jury_locked ? (
            <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] bg-gold-surface px-3 py-1 text-xs font-bold text-gold">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Terkunci</span>
            </span>
          ) : null
        }
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6">
        {/* Broadcast Division & Mode Control Deck */}
        <section
          aria-label="Navigasi divisi dan mode kerja"
          className="card space-y-3 p-4"
        >
          <div
            className="grid grid-cols-2 gap-2 rounded-[12px] bg-paper-2 p-1.5"
            role="group"
            aria-label="Pilih Divisi"
          >
            {(['SMP', 'SMA'] as const).map((div) => {
              const isSelected = activeDivision === div;
              return (
                <button
                  key={div}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => updateUrlParams({ division: div })}
                  className={`min-h-[44px] rounded-[9px] px-4 py-2 text-sm font-bold transition-colors ${
                    isSelected
                      ? 'bg-accent text-accent-ink shadow-sm'
                      : 'text-ink-2 hover:bg-paper-3 hover:text-ink'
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
            className="grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'input'}
              onClick={() => updateUrlParams({ tab: 'input' })}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border px-3 py-2 text-sm font-bold transition-colors ${
                activeTab === 'input'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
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
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border px-3 py-2 text-sm font-bold transition-colors ${
                activeTab === 'rankings'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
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
            <div className="card space-y-4 p-5">
              <div className="h-5 w-44 rounded-[6px] bg-paper-2 motion-safe:animate-pulse" />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="h-12 rounded-[10px] border border-rule bg-paper-2 motion-safe:animate-pulse" />
                <div className="h-12 rounded-[10px] border border-rule bg-paper-2 motion-safe:animate-pulse" />
                <div className="h-12 rounded-[10px] border border-rule bg-paper-2 motion-safe:animate-pulse" />
                <div className="h-12 rounded-[10px] border border-rule bg-paper-2 motion-safe:animate-pulse" />
              </div>
              <div className="space-y-3 pt-2">
                <div className="h-16 rounded-[10px] border border-rule bg-paper-2 motion-safe:animate-pulse" />
                <div className="h-16 rounded-[10px] border border-rule bg-paper-2 motion-safe:animate-pulse" />
              </div>
            </div>
          </section>
        ) : null}

        {/* State 2: Error */}
        {effectiveStatus === 'error' ? (
          <section
            role="alert"
            className="card space-y-4 border-error/50 p-6"
            aria-labelledby="scoring-error-title"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-6 w-6 shrink-0 text-error"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 id="scoring-error-title" className="text-lg font-extrabold text-ink">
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
              className="btn btn--primary"
            >
              Coba Lagi
            </button>
          </section>
        ) : null}

        {/* State 3a: Empty - No Event */}
        {effectiveStatus === 'ready' && scopedData && !currentEvent ? (
          <section className="card space-y-4 p-6" aria-labelledby="no-event-title">
            <h2 id="no-event-title" className="text-lg font-extrabold text-ink">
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
                className="btn btn--primary"
              >
                Periksa Ulang
              </button>
              <Link href="/" className="btn btn--secondary">
                Halaman Voting Publik
              </Link>
            </div>
          </section>
        ) : null}

        {/* State 3b: Empty - No Contingents in Division */}
        {effectiveStatus === 'ready' &&
        scopedData &&
        currentEvent &&
        scopedData.contingents.length === 0 ? (
          <section className="card space-y-4 p-6" aria-labelledby="no-contingent-title">
            <h2 id="no-contingent-title" className="text-lg font-extrabold text-ink">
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
                className="btn btn--primary"
              >
                Lihat Divisi {activeDivision === 'SMP' ? 'SMA' : 'SMP'}
              </button>
              <button
                type="button"
                onClick={triggerReload}
                className="btn btn--secondary"
              >
                Muat Ulang
              </button>
            </div>
          </section>
        ) : null}

        {/* State 4: Full Workspace */}
        {effectiveStatus === 'ready' &&
        scopedData &&
        currentEvent &&
        scopedData.contingents.length > 0 ? (
          <div className="space-y-5">
            {currentEvent.is_jury_locked ? (
              <div
                role="status"
                className="card flex items-start gap-3 border-gold-bright/60 bg-gold-surface/40 px-4 py-3.5 text-sm text-ink"
              >
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
                <div>
                  <p className="font-bold">
                    Penilaian juri sedang dikunci untuk event ini.
                  </p>
                  <p className="text-ink-2">
                    Input nilai dan perubahan penalti dinonaktifkan sampai kunci juri
                    dibuka kembali oleh koordinator panitia.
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

      <footer className="mt-8 border-t border-rule bg-plate py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-muted">
          <span>Meja Rekapitulasi Juri · Draft otomatis tersimpan lokal per perangkat</span>
          <Link href="/admin/audit" className="font-semibold text-ink-2 hover:text-accent">
            Buka Audit &amp; Berita Acara
          </Link>
        </div>
      </footer>
    </div>
  );
}
