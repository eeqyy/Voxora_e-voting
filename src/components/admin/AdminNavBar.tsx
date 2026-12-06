'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ClipboardCheck,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  SlidersHorizontal,
  Tv,
} from 'lucide-react';
import type { EventConfig } from '@/types/domain';

interface AdminNavBarProps {
  adminDisplayName: string;
  title: string;
  activeRoute: 'overview' | 'scoring' | 'audit';
  events: EventConfig[];
  selectedEvent: EventConfig | null;
  onSelectEvent: (eventId: string) => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  statusBadge?: ReactNode;
}

export function AdminNavBar({
  adminDisplayName,
  title,
  activeRoute,
  events,
  selectedEvent,
  onSelectEvent,
  onRefresh,
  isRefreshing = false,
  statusBadge,
}: AdminNavBarProps) {
  const eventQuery = selectedEvent ? `?eventId=${encodeURIComponent(selectedEvent.id)}` : '';

  return (
    <header className="sticky top-0 z-20 border-b-[3px] border-ink bg-paper-2 px-4 py-3">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-2">
              Panitia: {adminDisplayName}
            </p>
            <h1 className="text-xl sm:text-2xl text-ink">{title}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusBadge}
            {selectedEvent ? (
              <>
                <Link
                  href={`/e/${selectedEvent.slug}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink bg-plate px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Voting Publik</span>
                </Link>
                <Link
                  href={`/leaderboard/${selectedEvent.slug}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink bg-plate px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                >
                  <Tv className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Papan Skor 16:9</span>
                </Link>
              </>
            ) : null}

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Muat ulang data dashboard"
              className="btn btn--secondary min-h-[44px] min-w-[44px] px-3 text-xs normal-case hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? 'motion-safe:animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <nav
            aria-label="Navigasi panel admin"
            className="flex flex-wrap items-center gap-2"
          >
            <Link
              href={`/admin${eventQuery}`}
              aria-current={activeRoute === 'overview' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                activeRoute === 'overview'
                  ? 'bg-ink text-plate-ink'
                  : 'bg-plate text-ink hover:bg-paper-3'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Kontrol Event</span>
            </Link>

            <Link
              href={`/admin/scoring${eventQuery}`}
              aria-current={activeRoute === 'scoring' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                activeRoute === 'scoring'
                  ? 'bg-ink text-plate-ink'
                  : 'bg-plate text-ink hover:bg-paper-3'
              }`}
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Penilaian Juri</span>
            </Link>

            <Link
              href={`/admin/audit${eventQuery}`}
              aria-current={activeRoute === 'audit' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-1.5 border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                activeRoute === 'audit'
                  ? 'bg-ink text-plate-ink'
                  : 'bg-plate text-ink hover:bg-paper-3'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Audit &amp; Ekspor</span>
            </Link>
          </nav>

          {events.length > 0 ? (
            <div className="min-w-0 md:w-80">
              <label htmlFor="admin-event-selector" className="sr-only">
                Pilih Event
              </label>
              <select
                id="admin-event-selector"
                value={selectedEvent?.id ?? ''}
                onChange={(e) => onSelectEvent(e.target.value)}
                className="min-h-[44px] w-full border-2 border-ink bg-plate px-3 py-2 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} {ev.is_active ? '(Aktif)' : '(Arsip)'}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
