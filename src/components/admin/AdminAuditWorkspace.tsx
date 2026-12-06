'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Search,
} from 'lucide-react';
import { uuidSchema } from '@/lib/validation';
import { AdminNavBar } from './AdminNavBar';
import type { AuditActorType, AuditLog, EventConfig } from '@/types/domain';

const AUDIT_PAGE_LIMIT = 100;

type ActorTypeFilter = 'all' | AuditActorType;

interface AuditApiResponse {
  events: EventConfig[];
  event: EventConfig | null;
  logs: AuditLog[];
  totalCount: number;
  filters: {
    eventId: string | null;
    actorType: ActorTypeFilter;
    action: string;
  };
}

interface AdminAuditWorkspaceProps {
  adminDisplayName: string;
  initialEventId: string | null;
  initialActorType: ActorTypeFilter;
  initialAction: string;
}

const ACTOR_OPTIONS: Array<{ value: ActorTypeFilter; label: string }> = [
  { value: 'all', label: 'Semua Aktor' },
  { value: 'admin', label: 'Admin & Juri' },
  { value: 'voter', label: 'Pemilih Publik' },
  { value: 'webhook', label: 'Webhook QRIS' },
];

const ACTION_PRESETS: Array<{ label: string; action: string; actorType?: ActorTypeFilter }> = [
  { label: 'Semua Aksi', action: '', actorType: 'all' },
  { label: 'Aktivitas Juri', action: 'JURY', actorType: 'admin' },
  { label: 'Vote Gratis', action: 'CAST_FREE_VOTE', actorType: 'voter' },
  { label: 'Vote QRIS', action: 'CONFIRM_PAID_VOTE', actorType: 'webhook' },
  { label: 'LATE_PAID', action: 'LATE_PAID', actorType: 'webhook' },
  { label: 'Ekspor Berita Acara', action: 'export.generated', actorType: 'admin' },
];

function parseActorTypeParam(
  value: string | null,
  fallback: ActorTypeFilter
): ActorTypeFilter {
  if (
    value === 'all' ||
    value === 'admin' ||
    value === 'voter' ||
    value === 'webhook'
  ) {
    return value;
  }
  return fallback;
}

function formatDateTimeId(value: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return value;
  }
  return (
    new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: 'Asia/Jakarta',
    }).format(new Date(parsed)) + ' WIB'
  );
}

function summarizeMetadata(metadata: Record<string, unknown> | null | undefined): string {
  if (!metadata || typeof metadata !== 'object') {
    return '-';
  }
  const entries = Object.entries(metadata).filter(
    ([, val]) => val !== null && val !== undefined && val !== ''
  );
  if (entries.length === 0) {
    return '-';
  }
  return entries
    .slice(0, 4)
    .map(([key, val]) => {
      const text =
        typeof val === 'object' ? JSON.stringify(val) : String(val);
      return `${key}: ${text}`;
    })
    .join(', ');
}

function actorLabel(actorType: AuditActorType): string {
  if (actorType === 'admin') return 'Admin / Juri';
  if (actorType === 'voter') return 'Pemilih';
  return 'Webhook';
}

export function AdminAuditWorkspace({
  adminDisplayName,
  initialEventId,
  initialActorType,
  initialAction,
}: AdminAuditWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawEventIdParam = searchParams.get('eventId');
  const activeEventId =
    rawEventIdParam && uuidSchema.safeParse(rawEventIdParam).success
      ? rawEventIdParam
      : initialEventId;
  const activeActorType = parseActorTypeParam(
    searchParams.get('actorType'),
    initialActorType
  );
  const activeAction = searchParams.get('action') ?? initialAction;

  const [actionDraft, setActionDraft] = useState(activeAction);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<AuditApiResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const skipNextFetchKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setActionDraft(activeAction);
  }, [activeAction]);

  const updateUrlParams = useCallback(
    (updates: {
      eventId?: string | null;
      actorType?: ActorTypeFilter;
      action?: string;
    }) => {
      const next = new URLSearchParams(searchParams.toString());

      if (updates.eventId !== undefined) {
        if (updates.eventId) {
          next.set('eventId', updates.eventId);
        } else {
          next.delete('eventId');
        }
      }
      if (updates.actorType !== undefined) {
        if (updates.actorType === 'all') {
          next.delete('actorType');
        } else {
          next.set('actorType', updates.actorType);
        }
      }
      if (updates.action !== undefined) {
        if (updates.action.trim().length > 0) {
          next.set('action', updates.action.trim());
        } else {
          next.delete('action');
        }
      }

      if (
        updates.eventId !== undefined ||
        updates.actorType !== undefined ||
        updates.action !== undefined
      ) {
        setOffset(0);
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
    const trimmedAction = activeAction.trim();
    const currentFetchKey = `${activeEventId ?? ''}|${activeActorType}|${trimmedAction}|${offset}|${reloadNonce}`;
    const skipKey = skipNextFetchKeyRef.current;
    skipNextFetchKeyRef.current = null;
    if (skipKey === currentFetchKey) {
      return;
    }

    const controller = new AbortController();

    async function loadAuditData() {
      setStatus('loading');
      setErrorMessage(null);

      try {
        const params = new URLSearchParams();
        if (activeEventId) {
          params.set('eventId', activeEventId);
        }
        params.set('actorType', activeActorType);
        if (trimmedAction.length > 0) {
          params.set('action', trimmedAction);
        }
        params.set('limit', String(AUDIT_PAGE_LIMIT));
        params.set('offset', String(offset));

        const response = await fetch(`/api/admin/audit?${params.toString()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload) {
          setErrorMessage(
            payload?.error ?? `Gagal memuat log audit (HTTP ${response.status}).`
          );
          setStatus('error');
          return;
        }

        const typed = payload as AuditApiResponse;
        setData(typed);
        setStatus('ready');

        if (!activeEventId && typed.event?.id) {
          skipNextFetchKeyRef.current = `${typed.event.id}|${activeActorType}|${trimmedAction}|${offset}|${reloadNonce}`;
          updateUrlParams({ eventId: typed.event.id });
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        setErrorMessage('Koneksi terputus saat memuat log audit.');
        setStatus('error');
      }
    }

    void loadAuditData();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEventId, activeActorType, activeAction, offset, reloadNonce]);

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    updateUrlParams({ action: actionDraft });
  }

  const eventsList = data?.events ?? [];
  const currentEvent = data?.event ?? null;
  const logs = data?.logs ?? [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="min-h-dvh bg-paper text-ink pb-12">
      <AdminNavBar
        adminDisplayName={adminDisplayName}
        title="Audit Log & Ekspor Berita Acara"
        activeRoute="audit"
        events={eventsList}
        selectedEvent={currentEvent}
        onSelectEvent={(eventId) => updateUrlParams({ eventId })}
        onRefresh={triggerReload}
        isRefreshing={status === 'loading'}
      />

      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-5">
        {/* State 1: Loading */}
        {status === 'loading' ? (
          <section aria-label="Memuat log audit dan opsi ekspor" className="space-y-4">
            <div className="h-36 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
            <div className="h-28 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
            <div className="h-72 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
          </section>
        ) : null}

        {/* State 2: Error */}
        {status === 'error' ? (
          <section
            role="alert"
            className="card border-error p-6 space-y-4"
            aria-labelledby="audit-error-title"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="h-6 w-6 shrink-0 text-error mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 id="audit-error-title" className="text-lg text-ink">
                  Gagal Memuat Audit Log
                </h2>
                <p className="text-sm text-ink-2">
                  {errorMessage ?? 'Terjadi gangguan saat mengambil catatan audit.'}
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

        {/* State 3a: Empty - No Events */}
        {status === 'ready' && data && !currentEvent ? (
          <section className="card p-6 space-y-4" aria-labelledby="audit-no-event-title">
            <h2 id="audit-no-event-title" className="text-lg text-ink">
              Belum Ada Event Terdaftar
            </h2>
            <p className="text-sm text-ink-2">
              Buat event terlebih dahulu di Dashboard Admin Utama untuk melihat log aktivitas dan mengekspor Berita Acara.
            </p>
            <Link
              href="/admin"
              className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
            >
              Buka Dashboard Admin
            </Link>
          </section>
        ) : null}

        {/* State 4: Ready with Event */}
        {status === 'ready' && data && currentEvent ? (
          <div className="space-y-5">
            {/* Berita Acara Export Panel */}
            <section className="card p-5 space-y-4" aria-labelledby="export-panel-heading">
              <div className="border-b-2 border-ink pb-3">
                <h2 id="export-panel-heading" className="text-lg text-ink">
                  Ekspor Berita Acara Resmi
                </h2>
                <p className="text-sm text-ink-2">
                  Setiap pengunduhan dokumen PDF maupun Excel dicatat ke dalam audit log event {currentEvent.name}.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="border-2 border-ink bg-paper p-4 space-y-3">
                  <div className="flex items-start gap-2">
                    <FileText className="h-5 w-5 shrink-0 text-ink mt-0.5" aria-hidden="true" />
                    <div>
                      <h3 className="text-base text-ink">Berita Acara Nilai Juri</h3>
                      <p className="text-xs text-ink-2">
                        Memisahkan divisi SMP dan SMA, nilai per slot juri, penalti, nilai akhir, juara kategori, dan blok tanda tangan.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=jury&format=pdf`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border-2 border-ink bg-accent px-3 py-2 text-xs font-medium text-accent-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                    >
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh PDF Juri</span>
                    </a>
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=jury&format=xlsx`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                    >
                      <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh Excel Juri</span>
                    </a>
                  </div>
                </div>

                <div className="border-2 border-ink bg-paper p-4 space-y-3">
                  <div className="flex items-start gap-2">
                    <FileSpreadsheet className="h-5 w-5 shrink-0 text-ink mt-0.5" aria-hidden="true" />
                    <div>
                      <h3 className="text-base text-ink">Berita Acara Voting Publik</h3>
                      <p className="text-xs text-ink-2">
                        Rekap suara gratis Google vs berbayar QRIS per kategori SMP/SMA serta daftar transaksi LATE_PAID untuk refund.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=voting&format=pdf`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                    >
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh PDF Voting</span>
                    </a>
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=voting&format=xlsx`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                    >
                      <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh Excel Voting</span>
                    </a>
                  </div>
                </div>
              </div>
            </section>

            {/* Audit Log Filter Panel */}
            <section className="card p-5 space-y-4" aria-labelledby="audit-filter-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink pb-3">
                <div className="flex items-center gap-2">
                  <Filter className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <h2 id="audit-filter-heading" className="text-lg text-ink">
                    Filter Jejak Audit
                  </h2>
                </div>
                <span className="figure text-sm text-ink-2">
                  Total Catatan: {totalCount}
                </span>
              </div>

              {/* Actor Type Filter */}
              <div
                role="group"
                aria-label="Filter tipe aktor"
                className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              >
                {ACTOR_OPTIONS.map((option) => {
                  const selected = activeActorType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateUrlParams({ actorType: option.value })}
                      className={`min-h-[44px] border-2 border-ink px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                        selected
                          ? 'bg-ink text-plate-ink'
                          : 'bg-paper-2 text-ink hover:bg-paper-3'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick Action Presets */}
              <div className="flex flex-wrap gap-2" aria-label="Preset filter aktivitas">
                {ACTION_PRESETS.map((preset) => {
                  const isCurrent =
                    activeAction === preset.action &&
                    (!preset.actorType || activeActorType === preset.actorType);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        updateUrlParams({
                          action: preset.action,
                          actorType: preset.actorType ?? activeActorType,
                        })
                      }
                      className={`min-h-[44px] border-2 border-ink px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
                        isCurrent
                          ? 'bg-accent text-accent-ink'
                          : 'bg-paper text-ink hover:bg-paper-2'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Search by Action String */}
              <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor="audit-action-search" className="sr-only">
                    Cari kode aksi audit
                  </label>
                  <input
                    id="audit-action-search"
                    type="text"
                    value={actionDraft}
                    onChange={(e) => setActionDraft(e.target.value)}
                    placeholder="Cari aksi (misalnya JURY, VOTE, LATE_PAID, event.freeze)..."
                    className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn--primary min-h-[44px] px-4 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Cari</span>
                </button>
                {activeAction || activeActorType !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActionDraft('');
                      updateUrlParams({ actorType: 'all', action: '' });
                    }}
                    className="btn btn--secondary min-h-[44px] px-3 text-xs normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  >
                    Reset Filter
                  </button>
                ) : null}
              </form>
            </section>

            {/* Audit Log Table or Empty State */}
            <section className="card p-5 space-y-4" aria-labelledby="audit-table-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink pb-3">
                <h2 id="audit-table-heading" className="text-lg text-ink">
                  Riwayat Aktivitas Tercatat
                </h2>
                <span className="figure text-xs text-ink-2">
                  {logs.length > 0
                    ? `Menampilkan ${offset + 1}–${offset + logs.length} dari ${totalCount} baris`
                    : `Menampilkan 0 dari ${totalCount} baris`}
                </span>
              </div>

              {logs.length === 0 ? (
                <div className="border-2 border-rule bg-paper p-5 space-y-3">
                  <p className="text-sm font-medium text-ink">
                    Tidak ada catatan audit yang cocok dengan filter saat ini.
                  </p>
                  <p className="text-sm text-ink-2">
                    Coba ubah tipe aktor atau hapus kata kunci pencarian aksi.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActionDraft('');
                      updateUrlParams({ actorType: 'all', action: '' });
                    }}
                    className="btn btn--secondary min-h-[44px] normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  >
                    Tampilkan Semua Catatan
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border-2 border-ink bg-paper">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-ink bg-paper-2">
                        <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Waktu</th>
                        <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Aktor</th>
                        <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Aksi</th>
                        <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Entitas</th>
                        <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Ringkasan Detail</th>
                        <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Alamat IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((log) => (
                        <tr key={log.id} className="border-b border-rule align-top">
                          <td className="figure whitespace-nowrap px-3 py-2.5 text-xs text-ink-2">
                            {formatDateTimeId(log.created_at)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="inline-block border border-ink bg-paper-2 px-2 py-0.5 text-xs font-medium text-ink">
                              {actorLabel(log.actor_type)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-ink">
                            {log.action}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-ink-2">
                            <span>{log.entity_type}</span>
                            <span className="figure block text-muted">
                              {log.entity_id.slice(0, 14)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-ink-2 max-w-md break-words">
                            {summarizeMetadata(log.metadata)}
                          </td>
                          <td className="figure px-3 py-2.5 text-xs text-ink-2">
                            {log.ip_address ?? '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {totalCount > AUDIT_PAGE_LIMIT || offset > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink pt-3">
                  <span className="figure text-xs text-ink-2">
                    Halaman {Math.floor(offset / AUDIT_PAGE_LIMIT) + 1} dari{' '}
                    {Math.max(1, Math.ceil(totalCount / AUDIT_PAGE_LIMIT))}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={offset === 0}
                      onClick={() =>
                        setOffset((prev) => Math.max(0, prev - AUDIT_PAGE_LIMIT))
                      }
                      className="btn btn--secondary min-h-[44px] px-3 text-xs normal-case disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    >
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={offset + AUDIT_PAGE_LIMIT >= totalCount}
                      onClick={() => setOffset((prev) => prev + AUDIT_PAGE_LIMIT)}
                      className="btn btn--secondary min-h-[44px] px-3 text-xs normal-case disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
