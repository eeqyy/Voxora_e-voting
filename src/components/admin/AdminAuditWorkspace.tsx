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

const ACTION_PRESETS: Array<{
  label: string;
  action: string;
  actorType?: ActorTypeFilter;
}> = [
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
      const text = typeof val === 'object' ? JSON.stringify(val) : String(val);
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
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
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

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6">
        {/* State 1: Loading */}
        {status === 'loading' ? (
          <section aria-label="Memuat log audit dan opsi ekspor" className="space-y-4">
            <div className="h-36 rounded-[14px] border border-rule bg-plate motion-safe:animate-pulse" />
            <div className="h-28 rounded-[14px] border border-rule bg-plate motion-safe:animate-pulse" />
            <div className="h-72 rounded-[14px] border border-rule bg-plate motion-safe:animate-pulse" />
          </section>
        ) : null}

        {/* State 2: Error */}
        {status === 'error' ? (
          <section
            role="alert"
            className="card space-y-4 border-error/50 p-6"
            aria-labelledby="audit-error-title"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-6 w-6 shrink-0 text-error"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 id="audit-error-title" className="text-lg font-extrabold text-ink">
                  Gagal Memuat Audit Log
                </h2>
                <p className="text-sm text-ink-2">
                  {errorMessage ?? 'Terjadi gangguan saat mengambil catatan audit.'}
                </p>
              </div>
            </div>
            <button type="button" onClick={triggerReload} className="btn btn--primary">
              Coba Lagi
            </button>
          </section>
        ) : null}

        {/* State 3a: Empty - No Events */}
        {status === 'ready' && data && !currentEvent ? (
          <section
            className="card space-y-4 p-6"
            aria-labelledby="audit-no-event-title"
          >
            <h2 id="audit-no-event-title" className="text-xl font-extrabold text-ink">
              Belum Ada Event Terdaftar
            </h2>
            <p className="text-sm text-ink-2">
              Buat event terlebih dahulu di Dashboard Admin Utama untuk melihat log
              aktivitas dan mengekspor Berita Acara.
            </p>
            <Link href="/admin" className="btn btn--primary">
              Buka Dashboard Admin
            </Link>
          </section>
        ) : null}

        {/* State 4: Ready with Event */}
        {status === 'ready' && data && currentEvent ? (
          <div className="space-y-5">
            {/* Berita Acara Export Panel */}
            <section className="card space-y-4 p-5" aria-labelledby="export-panel-heading">
              <div className="border-b border-rule pb-3">
                <h2 id="export-panel-heading" className="text-lg font-extrabold text-ink">
                  Ekspor Berita Acara Resmi
                </h2>
                <p className="text-sm text-ink-2">
                  Setiap pengunduhan dokumen PDF maupun Excel dicatat otomatis ke dalam
                  audit log event {currentEvent.name}.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-3.5 rounded-[14px] border border-rule bg-paper p-4">
                  <div className="flex items-start gap-2.5">
                    <FileText
                      className="mt-0.5 h-5 w-5 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="text-base font-extrabold text-ink">
                        Berita Acara Nilai Juri
                      </h3>
                      <p className="text-xs leading-relaxed text-ink-2">
                        Memisahkan divisi SMP dan SMA, nilai per slot juri, penalti, nilai
                        akhir, juara kategori, dan kolom tanda tangan resmi.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=jury&format=pdf`}
                      className="btn btn--primary flex-1 text-xs"
                    >
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh PDF Juri</span>
                    </a>
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=jury&format=xlsx`}
                      className="btn btn--secondary flex-1 text-xs"
                    >
                      <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh Excel Juri</span>
                    </a>
                  </div>
                </div>

                <div className="space-y-3.5 rounded-[14px] border border-rule bg-paper p-4">
                  <div className="flex items-start gap-2.5">
                    <FileSpreadsheet
                      className="mt-0.5 h-5 w-5 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="text-base font-extrabold text-ink">
                        Berita Acara Voting Publik
                      </h3>
                      <p className="text-xs leading-relaxed text-ink-2">
                        Rekap suara gratis Google dan berbayar QRIS per kategori SMP/SMA
                        serta lampiran transaksi LATE_PAID untuk refund.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=voting&format=pdf`}
                      className="btn btn--primary flex-1 text-xs"
                    >
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh PDF Voting</span>
                    </a>
                    <a
                      href={`/api/admin/export?eventId=${encodeURIComponent(
                        currentEvent.id
                      )}&scope=voting&format=xlsx`}
                      className="btn btn--secondary flex-1 text-xs"
                    >
                      <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unduh Excel Voting</span>
                    </a>
                  </div>
                </div>
              </div>
            </section>

            {/* Audit Log Filter Panel */}
            <section className="card space-y-4 p-5" aria-labelledby="audit-filter-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                <div className="flex items-center gap-2">
                  <Filter className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                  <h2
                    id="audit-filter-heading"
                    className="text-lg font-extrabold text-ink"
                  >
                    Filter Jejak Audit
                  </h2>
                </div>
                <span className="figure rounded-[6px] bg-paper-2 px-2.5 py-1 text-xs font-bold text-ink-2">
                  Total Catatan: {totalCount}
                </span>
              </div>

              {/* Actor Type Filter */}
              <div
                role="group"
                aria-label="Filter tipe aktor"
                className="grid grid-cols-2 gap-2 rounded-[12px] bg-paper-2 p-1.5 sm:grid-cols-4"
              >
                {ACTOR_OPTIONS.map((option) => {
                  const selected = activeActorType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateUrlParams({ actorType: option.value })}
                      className={`min-h-[42px] rounded-[9px] px-3 py-2 text-xs font-bold transition-colors ${
                        selected
                          ? 'bg-accent text-accent-ink shadow-sm'
                          : 'text-ink-2 hover:bg-paper-3 hover:text-ink'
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
                      className={`min-h-[38px] rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isCurrent
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-rule bg-paper text-ink-2 hover:border-accent hover:text-ink'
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
                    className="min-h-[44px] w-full rounded-[10px] border border-rule bg-paper px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-accent"
                  />
                </div>
                <button type="submit" className="btn btn--primary px-4">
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
                    className="btn btn--secondary px-3.5 text-xs"
                  >
                    Reset Filter
                  </button>
                ) : null}
              </form>
            </section>

            {/* Audit Log Table or Empty State */}
            <section className="card space-y-4 p-5" aria-labelledby="audit-table-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                <h2 id="audit-table-heading" className="text-lg font-extrabold text-ink">
                  Riwayat Aktivitas Tercatat
                </h2>
                <span className="figure text-xs font-semibold text-ink-2">
                  {logs.length > 0
                    ? `Menampilkan ${offset + 1}–${offset + logs.length} dari ${totalCount} baris`
                    : `Menampilkan 0 dari ${totalCount} baris`}
                </span>
              </div>

              {logs.length === 0 ? (
                <div className="space-y-3 rounded-[12px] border border-dashed border-rule bg-paper p-5">
                  <p className="text-sm font-bold text-ink">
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
                    className="btn btn--secondary"
                  >
                    Tampilkan Semua Catatan
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-[12px] border border-rule bg-paper">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-rule bg-paper-2 text-xs font-bold text-ink-2">
                        <th className="px-3.5 py-3">Waktu</th>
                        <th className="px-3.5 py-3">Aktor</th>
                        <th className="px-3.5 py-3">Aksi</th>
                        <th className="px-3.5 py-3">Entitas</th>
                        <th className="px-3.5 py-3">Ringkasan Detail</th>
                        <th className="px-3.5 py-3">Alamat IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((log) => (
                        <tr
                          key={log.id}
                          className="border-b border-rule align-top last:border-b-0 odd:bg-plate even:bg-paper"
                        >
                          <td className="figure whitespace-nowrap px-3.5 py-3 text-xs text-ink-2">
                            {formatDateTimeId(log.created_at)}
                          </td>
                          <td className="px-3.5 py-3">
                            <span className="inline-block rounded-[6px] bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent">
                              {actorLabel(log.actor_type)}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 font-bold text-ink">{log.action}</td>
                          <td className="px-3.5 py-3 text-xs text-ink-2">
                            <span>{log.entity_type}</span>
                            <span className="figure block text-muted">
                              {log.entity_id.slice(0, 14)}
                            </span>
                          </td>
                          <td className="max-w-md break-words px-3.5 py-3 text-xs text-ink-2">
                            {summarizeMetadata(log.metadata)}
                          </td>
                          <td className="figure px-3.5 py-3 text-xs text-ink-2">
                            {log.ip_address ?? '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {totalCount > AUDIT_PAGE_LIMIT || offset > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
                  <span className="figure text-xs font-semibold text-ink-2">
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
                      className="btn btn--secondary min-h-[40px] px-3.5 text-xs"
                    >
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={offset + AUDIT_PAGE_LIMIT >= totalCount}
                      onClick={() => setOffset((prev) => prev + AUDIT_PAGE_LIMIT)}
                      className="btn btn--secondary min-h-[40px] px-3.5 text-xs"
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

      <footer className="mt-8 border-t border-rule bg-plate py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-muted">
          <span>Audit Log Imutabel · Ekspor Berita Acara PDF &amp; Excel</span>
          <Link href="/admin" className="font-semibold text-ink-2 hover:text-accent">
            Kontrol Event
          </Link>
        </div>
      </footer>
    </div>
  );
}
