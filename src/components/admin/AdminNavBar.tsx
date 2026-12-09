'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ClipboardCheck,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Tv,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { createBrowserSupabase } from '@/lib/supabase/client';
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
  const [signingOut, setSigningOut] = useState(false);
  const eventQuery = selectedEvent ? `?eventId=${encodeURIComponent(selectedEvent.id)}` : '';

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createBrowserSupabase();
      await supabase.auth.signOut();
    } catch {
      // Ignore client env absence in isolated test environments
    } finally {
      window.location.assign('/admin/login');
    }
  }

  return (
    <header className="scorebug-hud sticky top-0 z-[200] px-4 py-3">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              aria-label="Ke beranda publik Voxora"
              className="flex h-10 w-11 shrink-0 items-center justify-center rounded-[10px] border border-rule bg-white text-[#014AAD] shadow-xs transition-transform duration-[160ms] hover:scale-[1.03]"
            >
              <BrandLogo className="h-5 w-auto" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-muted">
                Ruang Kendali Panitia · {adminDisplayName}
              </p>
              <h1 className="truncate text-xl font-extrabold text-ink sm:text-2xl">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusBadge}
            {selectedEvent ? (
              <>
                <Link
                  href={`/e/${selectedEvent.slug}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-rule bg-plate px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent hover:bg-paper-2"
                >
                  <ExternalLink className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>Voting Publik</span>
                </Link>
                <Link
                  href={`/leaderboard/${selectedEvent.slug}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-rule bg-plate px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent hover:bg-paper-2"
                >
                  <Tv className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>Papan Skor 16:9</span>
                </Link>
              </>
            ) : null}

            <ThemeToggle compact />

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Muat ulang data dashboard"
              className="btn btn--secondary min-h-[44px] min-w-[44px] px-3 text-xs"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? 'motion-safe:animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              aria-label="Keluar sesi panitia"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-rule bg-plate px-3 py-2 text-xs font-semibold text-ink-2 transition-colors hover:border-error hover:text-error disabled:cursor-not-allowed disabled:opacity-55"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Keluar</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-rule pt-2.5 md:flex-row md:items-center md:justify-between">
          <nav
            aria-label="Navigasi panel admin"
            className="flex flex-wrap items-center gap-2"
          >
            <Link
              href={`/admin${eventQuery}`}
              aria-current={activeRoute === 'overview' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border px-3.5 py-2 text-sm font-bold transition-colors ${
                activeRoute === 'overview'
                  ? 'border-accent bg-accent text-accent-ink shadow-sm'
                  : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Kontrol Event</span>
            </Link>

            <Link
              href={`/admin/scoring${eventQuery}`}
              aria-current={activeRoute === 'scoring' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border px-3.5 py-2 text-sm font-bold transition-colors ${
                activeRoute === 'scoring'
                  ? 'border-accent bg-accent text-accent-ink shadow-sm'
                  : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
              }`}
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Penilaian Juri</span>
            </Link>

            <Link
              href={`/admin/audit${eventQuery}`}
              aria-current={activeRoute === 'audit' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border px-3.5 py-2 text-sm font-bold transition-colors ${
                activeRoute === 'audit'
                  ? 'border-accent bg-accent text-accent-ink shadow-sm'
                  : 'border-rule bg-plate text-ink hover:border-accent hover:bg-paper-2'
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
                className="min-h-[44px] w-full rounded-[10px] border border-rule bg-plate px-3 py-2 text-sm font-semibold text-ink focus:border-accent"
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
