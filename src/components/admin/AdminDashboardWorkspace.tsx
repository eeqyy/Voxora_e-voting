'use client';

import { useCallback, useState, useTransition, type FormEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Download,
  Plus,
  Receipt,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { AdminNavBar } from './AdminNavBar';
import { EventControlsSection } from './EventControlsSection';
import { ContingentManagerSection } from './ContingentManagerSection';
import type { Contingent, Division, EventConfig, Transaction } from '@/types/domain';

export type AdminOverviewTab = 'controls' | 'contingents' | 'refunds';

export interface LatePaidTransactionView extends Transaction {
  contingentLabel: string;
  division: Division | '-';
  categoryName: string;
}

interface AdminDashboardWorkspaceProps {
  adminDisplayName: string;
  events: EventConfig[];
  selectedEvent: EventConfig | null;
  contingents: Contingent[];
  latePaidTransactions: LatePaidTransactionView[];
  totalValidVotes: number;
  serverError: string | null;
  initialDivision: Division;
  initialTab: AdminOverviewTab;
}

function parseDivision(value: string | null, fallback: Division): Division {
  return value === 'SMA' ? 'SMA' : value === 'SMP' ? 'SMP' : fallback;
}

function parseTab(value: string | null, fallback: AdminOverviewTab): AdminOverviewTab {
  if (value === 'controls' || value === 'contingents' || value === 'refunds') {
    return value;
  }
  return fallback;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDateTimeId(value: string | null): string {
  if (!value) return '-';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return (
    new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Jakarta',
    }).format(new Date(parsed)) + ' WIB'
  );
}

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function AdminDashboardWorkspace({
  adminDisplayName,
  events,
  selectedEvent,
  contingents,
  latePaidTransactions,
  totalValidVotes,
  serverError,
  initialDivision,
  initialTab,
}: AdminDashboardWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const activeDivision = parseDivision(searchParams.get('division'), initialDivision);
  const activeTab = parseTab(searchParams.get('tab'), initialTab);

  // Empty-state initial event creation state
  const [emptyName, setEmptyName] = useState('');
  const [emptySlug, setEmptySlug] = useState('');
  const [emptyStartLocal, setEmptyStartLocal] = useState(() =>
    toDatetimeLocalValue(new Date().toISOString())
  );
  const [emptyEndLocal, setEmptyEndLocal] = useState(() =>
    toDatetimeLocalValue(new Date(Date.now() + 8 * 3600 * 1000).toISOString())
  );
  const [emptyError, setEmptyError] = useState<string | null>(null);
  const [isCreatingInitial, setIsCreatingInitial] = useState(false);

  const updateUrlParams = useCallback(
    (updates: {
      eventId?: string | null;
      division?: Division;
      tab?: AdminOverviewTab;
    }) => {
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
      startTransition(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    },
    [pathname, router, searchParams]
  );

  const handleRefresh = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);

  async function handleCreateFirstEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEmptyError(null);

    const startDate = new Date(emptyStartLocal);
    const endDate = new Date(emptyEndLocal);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate.getTime() <= startDate.getTime()
    ) {
      setEmptyError('Waktu tutup voting harus setelah waktu buka voting.');
      return;
    }

    setIsCreatingInitial(true);
    try {
      const response = await fetch('/api/admin/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: emptyName.trim(),
          slug: emptySlug.trim().toLowerCase(),
          votingStartAt: startDate.toISOString(),
          votingEndAt: endDate.toISOString(),
          votePrice: 2000,
          juryCount: 4,
          voteCategories: [
            { division: 'SMP', name: 'Pasukan Terfavorit SMP', sortOrder: 1 },
            { division: 'SMA', name: 'Pasukan Terfavorit SMA', sortOrder: 1 },
          ],
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.event?.id) {
        setEmptyError(
          payload?.error ?? `Gagal membuat event (HTTP ${response.status}).`
        );
        setIsCreatingInitial(false);
        return;
      }

      setIsCreatingInitial(false);
      updateUrlParams({ eventId: payload.event.id });
      handleRefresh();
    } catch {
      setEmptyError('Koneksi terputus saat membuat event.');
      setIsCreatingInitial(false);
    }
  }

  const totalRefundNominal = latePaidTransactions.reduce(
    (sum, tx) => sum + tx.amount,
    0
  );

  return (
    <div className="min-h-dvh bg-paper text-ink pb-12">
      <AdminNavBar
        adminDisplayName={adminDisplayName}
        title="Dashboard Admin Utama"
        activeRoute="overview"
        events={events}
        selectedEvent={selectedEvent}
        onSelectEvent={(eventId) => updateUrlParams({ eventId })}
        onRefresh={handleRefresh}
        isRefreshing={isPending}
      />

      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-5">
        {/* State 1: Loading when no event is mounted yet */}
        {isPending && !selectedEvent && !serverError ? (
          <section aria-label="Memuat data dashboard" className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
              <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
              <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
              <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
            </div>
            <div className="h-72 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
          </section>
        ) : null}

        {/* State 2: Error */}
        {serverError ? (
          <section
            role="alert"
            className="card border-error p-6 space-y-4"
            aria-labelledby="overview-error-title"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="h-6 w-6 shrink-0 text-error mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 id="overview-error-title" className="text-lg text-ink">
                  Gagal Memuat Data Dashboard
                </h2>
                <p className="text-sm text-ink-2">{serverError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
            >
              Coba Lagi
            </button>
          </section>
        ) : null}

        {/* State 3: Empty - No Events */}
        {!isPending && !serverError && !selectedEvent ? (
          <section className="card p-6 space-y-4" aria-labelledby="empty-events-heading">
            <h2 id="empty-events-heading" className="text-lg text-ink">
              Belum Ada Event Perlombaan
            </h2>
            <p className="text-sm text-ink-2">
              Buat event lomba pertama untuk mengaktifkan kontrol voting, pendaftaran pasukan SMP/SMA, dan penilaian juri.
            </p>

            {emptyError ? (
              <div
                role="alert"
                className="flex items-start gap-2 border-2 border-error bg-paper p-3 text-sm text-error"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{emptyError}</span>
              </div>
            ) : null}

            <form onSubmit={handleCreateFirstEvent} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="first-ev-name" className="block text-sm font-medium text-ink">
                    Nama Event
                  </label>
                  <input
                    id="first-ev-name"
                    type="text"
                    required
                    value={emptyName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmptyName(val);
                      setEmptySlug(
                        val
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')
                          .replace(/^-+|-+$/g, '')
                      );
                    }}
                    placeholder="LKBB Nusantara 2026"
                    className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="first-ev-slug" className="block text-sm font-medium text-ink">
                    Slug URL
                  </label>
                  <input
                    id="first-ev-slug"
                    type="text"
                    required
                    value={emptySlug}
                    onChange={(e) => setEmptySlug(e.target.value.toLowerCase())}
                    placeholder="lkbb-nusantara-2026"
                    className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="first-ev-start" className="block text-sm font-medium text-ink">
                    Waktu Buka Voting
                  </label>
                  <input
                    id="first-ev-start"
                    type="datetime-local"
                    required
                    value={emptyStartLocal}
                    onChange={(e) => setEmptyStartLocal(e.target.value)}
                    className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="first-ev-end" className="block text-sm font-medium text-ink">
                    Waktu Tutup Voting
                  </label>
                  <input
                    id="first-ev-end"
                    type="datetime-local"
                    required
                    value={emptyEndLocal}
                    onChange={(e) => setEmptyEndLocal(e.target.value)}
                    className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreatingInitial}
                className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isCreatingInitial ? 'Membuat Event...' : 'Buat Event Pertama'}</span>
              </button>
            </form>
          </section>
        ) : null}

        {/* State 4: Full Operational Workspace */}
        {!serverError && selectedEvent ? (
          <div className="space-y-5">
            {latePaidTransactions.length > 0 && activeTab !== 'refunds' ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 border-2 border-error bg-plate px-4 py-3 text-sm text-ink"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="h-5 w-5 shrink-0 text-error mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium text-ink">
                      Terdapat <span className="figure">{latePaidTransactions.length}</span> transaksi QRIS terlambat (LATE_PAID) senilai{' '}
                      <span className="figure">{formatRupiah(totalRefundNominal)}</span> yang perlu direfund.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateUrlParams({ tab: 'refunds' })}
                  className="btn btn--secondary min-h-[44px] px-3 text-xs normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                >
                  Lihat Daftar Refund
                </button>
              </div>
            ) : null}

            {/* Workspace Sub-tabs */}
            <div
              role="tablist"
              aria-label="Bagian Dashboard Admin"
              className="grid grid-cols-1 gap-2 border-b-2 border-ink pb-3 sm:grid-cols-3"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'controls'}
                onClick={() => updateUrlParams({ tab: 'controls' })}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
                  activeTab === 'controls'
                    ? 'bg-accent text-accent-ink shadow-[0_3px_0_var(--color-accent-deep)]'
                    : 'bg-plate text-ink hover:bg-paper-2'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Kontrol &amp; Ekspor</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'contingents'}
                onClick={() => updateUrlParams({ tab: 'contingents' })}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
                  activeTab === 'contingents'
                    ? 'bg-accent text-accent-ink shadow-[0_3px_0_var(--color-accent-deep)]'
                    : 'bg-plate text-ink hover:bg-paper-2'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Pasukan (<span className="figure">{contingents.length}</span>)
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'refunds'}
                onClick={() => updateUrlParams({ tab: 'refunds' })}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
                  activeTab === 'refunds'
                    ? 'bg-accent text-accent-ink shadow-[0_3px_0_var(--color-accent-deep)]'
                    : 'bg-plate text-ink hover:bg-paper-2'
                }`}
              >
                <Receipt className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Refund LATE_PAID (<span className="figure">{latePaidTransactions.length}</span>)
                </span>
              </button>
            </div>

            {activeTab === 'controls' ? (
              <EventControlsSection
                event={selectedEvent}
                totalContingents={contingents.length}
                totalValidVotes={totalValidVotes}
                latePaidCount={latePaidTransactions.length}
                onEventUpdated={handleRefresh}
                onEventCreated={(newEventId) => {
                  updateUrlParams({ eventId: newEventId, tab: 'controls' });
                  handleRefresh();
                }}
              />
            ) : null}

            {activeTab === 'contingents' ? (
              <ContingentManagerSection
                eventId={selectedEvent.id}
                division={activeDivision}
                contingents={contingents}
                onDivisionChange={(div) => updateUrlParams({ division: div })}
                onContingentsChanged={handleRefresh}
              />
            ) : null}

            {activeTab === 'refunds' ? (
              <section className="card p-5 space-y-4" aria-labelledby="refunds-heading">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-3">
                  <div>
                    <h2 id="refunds-heading" className="text-lg text-ink">
                      Daftar Transaksi LATE_PAID (Perlu Refund)
                    </h2>
                    <p className="text-sm text-ink-2">
                      Pembayaran QRIS yang diterima setelah batas waktu voting ditutup atau event dinonaktifkan. Suara tidak dihitung dan dana wajib dikembalikan.
                    </p>
                  </div>

                  <a
                    href={`/api/admin/export?eventId=${encodeURIComponent(
                      selectedEvent.id
                    )}&scope=voting&format=xlsx`}
                    className="btn btn--secondary min-h-[44px] whitespace-nowrap px-3 text-xs normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Ekspor Refund Excel</span>
                  </a>
                </div>

                {latePaidTransactions.length === 0 ? (
                  <div className="border-2 border-rule bg-paper p-5">
                    <p className="text-sm font-medium text-ink">
                      Tidak ada transaksi LATE_PAID untuk event ini.
                    </p>
                    <p className="mt-1 text-sm text-ink-2">
                      Semua transaksi QRIS yang berhasil dibayar masuk dalam jendela voting aktif.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-ink">
                      Total wajib refund:{' '}
                      <span className="figure font-medium text-error">
                        {formatRupiah(totalRefundNominal)}
                      </span>{' '}
                      dari{' '}
                      <span className="figure font-medium">
                        {latePaidTransactions.length}
                      </span>{' '}
                      transaksi.
                    </p>

                    <div className="overflow-x-auto border-2 border-ink bg-paper">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b-2 border-ink bg-paper-2">
                            <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Order ID</th>
                            <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Divisi</th>
                            <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Pasukan</th>
                            <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Kategori</th>
                            <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Pemilih</th>
                            <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-2">Vote</th>
                            <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-2">Nominal</th>
                            <th className="px-3 py-2.5 text-xs font-medium text-ink-2">Waktu Bayar</th>
                          </tr>
                        </thead>
                        <tbody>
                          {latePaidTransactions.map((tx) => (
                            <tr key={tx.id} className="border-b border-rule">
                              <td className="figure px-3 py-2.5 text-ink">{tx.order_id}</td>
                              <td className="px-3 py-2.5 text-ink">{tx.division}</td>
                              <td className="px-3 py-2.5 text-ink">{tx.contingentLabel}</td>
                              <td className="px-3 py-2.5 text-ink-2">{tx.categoryName}</td>
                              <td className="px-3 py-2.5 text-ink-2">{tx.voter_name ?? '-'}</td>
                              <td className="figure px-3 py-2.5 text-right text-ink">
                                {tx.vote_quantity}
                              </td>
                              <td className="figure px-3 py-2.5 text-right font-medium text-error">
                                {formatRupiah(tx.amount)}
                              </td>
                              <td className="figure px-3 py-2.5 text-xs text-ink-2">
                                {formatDateTimeId(tx.paid_at)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            ) : null}
          </div>
        ) : null}
      </main>
    </div>
  );
}
