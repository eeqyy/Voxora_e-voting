'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import type { EventConfig } from '@/types/domain';

interface EventControlsSectionProps {
  event: EventConfig;
  totalContingents: number;
  totalValidVotes: number;
  latePaidCount: number;
  onEventUpdated: () => void;
  onEventCreated: (newEventId: string) => void;
}

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function fromDatetimeLocalValue(localValue: string): string | null {
  if (!localValue) {
    return null;
  }
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function EventControlsSection({
  event,
  totalContingents,
  totalValidVotes,
  latePaidCount,
  onEventUpdated,
  onEventCreated,
}: EventControlsSectionProps) {
  const [name, setName] = useState(event.name);
  const [isActive, setIsActive] = useState(event.is_active);
  const [isFrozen, setIsFrozen] = useState(event.is_frozen);
  const [isJuryLocked, setIsJuryLocked] = useState(event.is_jury_locked);
  const [freeVoteEnabled, setFreeVoteEnabled] = useState(event.free_vote_enabled);
  const [paidVoteEnabled, setPaidVoteEnabled] = useState(event.paid_vote_enabled);
  const [votingStartLocal, setVotingStartLocal] = useState(() =>
    toDatetimeLocalValue(event.voting_start_at)
  );
  const [votingEndLocal, setVotingEndLocal] = useState(() =>
    toDatetimeLocalValue(event.voting_end_at)
  );
  const [votePrice, setVotePrice] = useState(String(event.vote_price));
  const [juryCount, setJuryCount] = useState(event.jury_count);
  const [jurySlotLabels, setJurySlotLabels] = useState<string[]>(() =>
    Array.from({ length: event.jury_count }, (_, idx) => {
      const existing = event.jury_slot_labels?.[idx];
      return existing && existing.trim().length > 0 ? existing : `Juri ${idx + 1}`;
    })
  );

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const prevEventIdRef = useRef(event.id);

  // Create new event inline disclosure
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [newStartLocal, setNewStartLocal] = useState(() =>
    toDatetimeLocalValue(new Date().toISOString())
  );
  const [newEndLocal, setNewEndLocal] = useState(() =>
    toDatetimeLocalValue(new Date(Date.now() + 8 * 3600 * 1000).toISOString())
  );
  const [newVotePrice, setNewVotePrice] = useState('2000');
  const [newJuryCount, setNewJuryCount] = useState('4');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    setName(event.name);
    setIsActive(event.is_active);
    setIsFrozen(event.is_frozen);
    setIsJuryLocked(event.is_jury_locked);
    setFreeVoteEnabled(event.free_vote_enabled);
    setPaidVoteEnabled(event.paid_vote_enabled);
    setVotingStartLocal(toDatetimeLocalValue(event.voting_start_at));
    setVotingEndLocal(toDatetimeLocalValue(event.voting_end_at));
    setVotePrice(String(event.vote_price));
    setJuryCount(event.jury_count);
    setJurySlotLabels(
      Array.from({ length: event.jury_count }, (_, idx) => {
        const existing = event.jury_slot_labels?.[idx];
        return existing && existing.trim().length > 0 ? existing : `Juri ${idx + 1}`;
      })
    );
    if (prevEventIdRef.current !== event.id) {
      prevEventIdRef.current = event.id;
      setSaveError(null);
      setSaveSuccess(null);
    }
  }, [event]);

  function handleJuryCountChange(nextCount: number) {
    const clamped = Math.min(10, Math.max(1, nextCount));
    setJuryCount(clamped);
    setJurySlotLabels((prev) =>
      Array.from({ length: clamped }, (_, idx) => {
        const existing = prev[idx]?.trim();
        return existing && existing.length > 0 ? existing : `Juri ${idx + 1}`;
      })
    );
  }

  async function handleSaveControls(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const startIso = fromDatetimeLocalValue(votingStartLocal);
    const endIso = fromDatetimeLocalValue(votingEndLocal);
    const parsedPrice = Number.parseInt(votePrice.trim(), 10);

    if (name.trim().length < 2) {
      setSaveError('Nama event minimal 2 karakter.');
      return;
    }
    if (!startIso || !endIso || Date.parse(endIso) <= Date.parse(startIso)) {
      setSaveError('Waktu tutup voting harus setelah waktu buka voting.');
      return;
    }
    if (!/^\d+$/.test(votePrice.trim()) || parsedPrice < 1) {
      setSaveError('Harga vote QRIS harus bilangan bulat positif.');
      return;
    }

    const cleanedLabels = jurySlotLabels.map(
      (label, idx) => label.trim() || `Juri ${idx + 1}`
    );

    setIsSaving(true);
    try {
      const response = await fetch(`/api/admin/events/${event.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          isActive,
          isFrozen,
          isJuryLocked,
          freeVoteEnabled,
          paidVoteEnabled,
          votingStartAt: startIso,
          votingEndAt: endIso,
          votePrice: parsedPrice,
          juryCount,
          jurySlotLabels: cleanedLabels,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setSaveError(
          payload?.error ?? `Gagal menyimpan pengaturan event (HTTP ${response.status}).`
        );
        setIsSaving(false);
        return;
      }

      setSaveSuccess('Pengaturan event berhasil disimpan dan dicatat ke audit log.');
      setIsSaving(false);
      onEventUpdated();
    } catch {
      setSaveError('Koneksi terputus saat menyimpan pengaturan event.');
      setIsSaving(false);
    }
  }

  async function handleCreateEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);

    const startIso = fromDatetimeLocalValue(newStartLocal);
    const endIso = fromDatetimeLocalValue(newEndLocal);
    const parsedPrice = Number.parseInt(newVotePrice.trim(), 10);
    const parsedJury = Number.parseInt(newJuryCount.trim(), 10);

    if (newName.trim().length < 2) {
      setCreateError('Nama event minimal 2 karakter.');
      return;
    }
    if (!/^[a-z0-9-]{2,100}$/.test(newSlug.trim())) {
      setCreateError('Slug hanya boleh huruf kecil, angka, dan tanda hubung (-).');
      return;
    }
    if (!startIso || !endIso || Date.parse(endIso) <= Date.parse(startIso)) {
      setCreateError('Waktu tutup voting harus setelah waktu buka voting.');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
      setCreateError('Harga vote harus bilangan bulat minimal 1.');
      return;
    }
    if (!Number.isInteger(parsedJury) || parsedJury < 1 || parsedJury > 10) {
      setCreateError('Jumlah juri harus antara 1 sampai 10.');
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch('/api/admin/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          slug: newSlug.trim(),
          votingStartAt: startIso,
          votingEndAt: endIso,
          votePrice: parsedPrice,
          juryCount: parsedJury,
          voteCategories: [
            { division: 'SMP', name: 'Pasukan Terfavorit SMP', sortOrder: 1 },
            { division: 'SMA', name: 'Pasukan Terfavorit SMA', sortOrder: 1 },
          ],
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.event?.id) {
        setCreateError(
          payload?.error ?? `Gagal membuat event baru (HTTP ${response.status}).`
        );
        setIsCreating(false);
        return;
      }

      setShowCreateForm(false);
      setNewName('');
      setNewSlug('');
      setSlugEditedManually(false);
      setIsCreating(false);
      onEventCreated(payload.event.id);
    } catch {
      setCreateError('Koneksi terputus saat membuat event baru.');
      setIsCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Real metrics summary row */}
      <section aria-label="Ringkasan status event" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="border-[3px] border-ink bg-plate p-4">
          <p className="text-xs font-medium text-ink-2">Total Pasukan</p>
          <p className="figure mt-1 text-2xl text-ink">{totalContingents}</p>
        </div>

        <div className="border-[3px] border-ink bg-plate p-4">
          <p className="text-xs font-medium text-ink-2">Total Vote Sah</p>
          <p className="figure mt-1 text-2xl text-ink">{totalValidVotes}</p>
        </div>

        <div className="border-[3px] border-ink bg-plate p-4">
          <p className="text-xs font-medium text-ink-2">Tarif Vote QRIS</p>
          <p className="figure mt-1 text-2xl text-ink">{formatRupiah(event.vote_price)}</p>
        </div>

        <div className="border-[3px] border-ink bg-plate p-4">
          <p className="text-xs font-medium text-ink-2">Transaksi LATE_PAID</p>
          <p className={`figure mt-1 text-2xl ${latePaidCount > 0 ? 'text-error' : 'text-ink'}`}>
            {latePaidCount}
          </p>
        </div>
      </section>

      {/* Quick Export Bar */}
      <section className="card p-5 space-y-3" aria-labelledby="quick-export-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="quick-export-heading" className="text-lg text-ink">
              Unduh Berita Acara Resmi
            </h2>
            <p className="text-sm text-ink-2">
              Dokumen hasil penilaian dewan juri dan rekapitulasi voting publik untuk event {event.name}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="btn btn--secondary min-h-[44px] px-3 text-xs normal-case hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{showCreateForm ? 'Tutup Form Event Baru' : 'Buat Event Baru'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <a
            href={`/api/admin/export?eventId=${encodeURIComponent(event.id)}&scope=jury&format=pdf`}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nilai Juri (PDF)</span>
          </a>
          <a
            href={`/api/admin/export?eventId=${encodeURIComponent(event.id)}&scope=jury&format=xlsx`}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nilai Juri (Excel)</span>
          </a>
          <a
            href={`/api/admin/export?eventId=${encodeURIComponent(event.id)}&scope=voting&format=pdf`}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Voting Publik (PDF)</span>
          </a>
          <a
            href={`/api/admin/export?eventId=${encodeURIComponent(event.id)}&scope=voting&format=xlsx`}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-ink bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Voting &amp; Refund (Excel)</span>
          </a>
        </div>
      </section>

      {/* Inline Create Event Form */}
      {showCreateForm ? (
        <section className="card p-5 space-y-4" aria-labelledby="create-event-heading">
          <h2 id="create-event-heading" className="text-lg text-ink">
            Buat Event Lomba Baru
          </h2>

          {createError ? (
            <div
              role="alert"
              className="flex items-start gap-2 border-2 border-error bg-paper p-3 text-sm text-error"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{createError}</span>
            </div>
          ) : null}

          <form onSubmit={handleCreateEvent} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="new-event-name" className="block text-sm font-medium text-ink">
                  Nama Event
                </label>
                <input
                  id="new-event-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewName(val);
                    if (!slugEditedManually) {
                      setNewSlug(slugifyName(val));
                    }
                  }}
                  placeholder="LKBB Garuda Nusantara 2026"
                  className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-event-slug" className="block text-sm font-medium text-ink">
                  Slug URL
                </label>
                <input
                  id="new-event-slug"
                  type="text"
                  required
                  value={newSlug}
                  onChange={(e) => {
                    setSlugEditedManually(true);
                    setNewSlug(e.target.value.toLowerCase());
                  }}
                  placeholder="lkbb-garuda-2026"
                  className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-event-start" className="block text-sm font-medium text-ink">
                  Waktu Buka Voting
                </label>
                <input
                  id="new-event-start"
                  type="datetime-local"
                  required
                  value={newStartLocal}
                  onChange={(e) => setNewStartLocal(e.target.value)}
                  className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-event-end" className="block text-sm font-medium text-ink">
                  Waktu Tutup Voting
                </label>
                <input
                  id="new-event-end"
                  type="datetime-local"
                  required
                  value={newEndLocal}
                  onChange={(e) => setNewEndLocal(e.target.value)}
                  className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-event-price" className="block text-sm font-medium text-ink">
                  Harga 1 Vote QRIS (IDR)
                </label>
                <input
                  id="new-event-price"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  required
                  value={newVotePrice}
                  onChange={(e) => setNewVotePrice(e.target.value)}
                  className="figure min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-event-jury" className="block text-sm font-medium text-ink">
                  Jumlah Slot Juri (1 sampai 10)
                </label>
                <input
                  id="new-event-jury"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10}
                  required
                  value={newJuryCount}
                  onChange={(e) => setNewJuryCount(e.target.value)}
                  className="figure min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isCreating}
                className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isCreating ? 'Menyimpan...' : 'Buat Event'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="btn btn--secondary min-h-[44px] normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Batal
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* Main Event Controls Form */}
      <section className="card p-5 space-y-5" aria-labelledby="event-controls-heading">
        <div className="border-b-2 border-ink pb-3">
          <h2 id="event-controls-heading" className="text-lg text-ink">
            Kontrol Operasional Event
          </h2>
          <p className="text-sm text-ink-2">
            Atur Mode Freeze, kunci nilai juri, status vote gratis/QRIS, jadwal voting, dan jumlah juri.
          </p>
        </div>

        <form onSubmit={handleSaveControls} className="space-y-5">
          {/* Status Toggle Grid */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div
              className={`flex min-h-[56px] items-center justify-between gap-3 border-2 border-ink px-4 py-3 transition-colors ${
                isFrozen ? 'bg-accent text-accent-ink' : 'bg-paper-2 text-ink'
              }`}
            >
              <div>
                <p id="switch-freeze-label" className="text-sm font-medium">
                  Mode Freeze Leaderboard
                </p>
                <p className={`text-xs ${isFrozen ? 'text-accent-ink' : 'text-ink-2'}`}>
                  Sembunyikan total suara publik menjelang penutupan
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isFrozen}
                aria-labelledby="switch-freeze-label"
                onClick={() => setIsFrozen((prev) => !prev)}
                className="figure min-h-[44px] shrink-0 whitespace-nowrap border-2 border-ink bg-plate px-3 py-1.5 text-xs text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                {isFrozen ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>

            <div
              className={`flex min-h-[56px] items-center justify-between gap-3 border-2 border-ink px-4 py-3 transition-colors ${
                isJuryLocked ? 'bg-accent text-accent-ink' : 'bg-paper-2 text-ink'
              }`}
            >
              <div className="flex items-start gap-2">
                {isJuryLocked ? (
                  <Lock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Unlock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div>
                  <p id="switch-jury-lock-label" className="text-sm font-medium">
                    Kunci Nilai Dewan Juri
                  </p>
                  <p className={`text-xs ${isJuryLocked ? 'text-accent-ink' : 'text-ink-2'}`}>
                    Cegah perubahan nilai dan penalti setelah finalisasi
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isJuryLocked}
                aria-labelledby="switch-jury-lock-label"
                onClick={() => setIsJuryLocked((prev) => !prev)}
                className="figure min-h-[44px] shrink-0 whitespace-nowrap border-2 border-ink bg-plate px-3 py-1.5 text-xs text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                {isJuryLocked ? 'Terkunci' : 'Terbuka'}
              </button>
            </div>

            <div className="flex min-h-[56px] items-center justify-between gap-3 border-2 border-ink bg-paper-2 px-4 py-3 text-ink">
              <div>
                <p id="switch-free-vote-label" className="text-sm font-medium">
                  Vote Gratis (Google Login)
                </p>
                <p className="text-xs text-ink-2">
                  1 suara gratis per akun Google per kategori
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={freeVoteEnabled}
                aria-labelledby="switch-free-vote-label"
                onClick={() => setFreeVoteEnabled((prev) => !prev)}
                className="figure min-h-[44px] shrink-0 whitespace-nowrap border-2 border-ink bg-plate px-3 py-1.5 text-xs text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                {freeVoteEnabled ? 'Dibuka' : 'Ditutup'}
              </button>
            </div>

            <div className="flex min-h-[56px] items-center justify-between gap-3 border-2 border-ink bg-paper-2 px-4 py-3 text-ink">
              <div>
                <p id="switch-paid-vote-label" className="text-sm font-medium">
                  Vote Berbayar (QRIS)
                </p>
                <p className="text-xs text-ink-2">
                  Dukungan suara berbayar tanpa batas per transaksi
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={paidVoteEnabled}
                aria-labelledby="switch-paid-vote-label"
                onClick={() => setPaidVoteEnabled((prev) => !prev)}
                className="figure min-h-[44px] shrink-0 whitespace-nowrap border-2 border-ink bg-plate px-3 py-1.5 text-xs text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                {paidVoteEnabled ? 'Dibuka' : 'Ditutup'}
              </button>
            </div>

            <div className="flex min-h-[56px] items-center justify-between gap-3 border-2 border-ink bg-paper-2 px-4 py-3 text-ink md:col-span-2">
              <div className="flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p id="switch-active-label" className="text-sm font-medium">
                    Status Event Aktif
                  </p>
                  <p className="text-xs text-ink-2">
                    Jika nonaktif, halaman publik tidak menerima vote baru dan transaksi terlambat masuk LATE_PAID
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                aria-labelledby="switch-active-label"
                onClick={() => setIsActive((prev) => !prev)}
                className="figure min-h-[44px] shrink-0 whitespace-nowrap border-2 border-ink bg-plate px-3 py-1.5 text-xs text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                {isActive ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </div>

          {/* Schedule, Price, and Jury Config */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="ctrl-event-name" className="block text-sm font-medium text-ink">
                Nama Event
              </label>
              <input
                id="ctrl-event-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ctrl-start-at" className="block text-sm font-medium text-ink">
                Waktu Buka Voting
              </label>
              <input
                id="ctrl-start-at"
                type="datetime-local"
                required
                value={votingStartLocal}
                onChange={(e) => setVotingStartLocal(e.target.value)}
                className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ctrl-end-at" className="block text-sm font-medium text-ink">
                Waktu Tutup Voting
              </label>
              <input
                id="ctrl-end-at"
                type="datetime-local"
                required
                value={votingEndLocal}
                onChange={(e) => setVotingEndLocal(e.target.value)}
                className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ctrl-vote-price" className="block text-sm font-medium text-ink">
                Harga 1 Vote QRIS (IDR)
              </label>
              <input
                id="ctrl-vote-price"
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={votePrice}
                onChange={(e) => setVotePrice(e.target.value)}
                className="figure min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ctrl-jury-count" className="block text-sm font-medium text-ink">
                Jumlah Slot Juri (1 sampai 10)
              </label>
              <input
                id="ctrl-jury-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                required
                value={juryCount}
                onChange={(e) =>
                  handleJuryCountChange(Number.parseInt(e.target.value || '1', 10))
                }
                className="figure min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              />
            </div>
          </div>

          {/* Jury Slot Labels */}
          <div className="space-y-2 border-t border-rule pt-4">
            <p className="text-sm font-medium text-ink">Label Slot Dewan Juri</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {jurySlotLabels.map((label, idx) => (
                <div key={idx} className="space-y-1">
                  <label
                    htmlFor={`slot-label-${idx + 1}`}
                    className="block text-xs text-ink-2"
                  >
                    Slot {idx + 1}
                  </label>
                  <input
                    id={`slot-label-${idx + 1}`}
                    type="text"
                    maxLength={50}
                    value={label}
                    onChange={(e) => {
                      const next = [...jurySlotLabels];
                      next[idx] = e.target.value;
                      setJurySlotLabels(next);
                    }}
                    className="min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  />
                </div>
              ))}
            </div>
          </div>

          {saveError ? (
            <div
              role="alert"
              className="flex items-start gap-2 border-2 border-error bg-paper p-3 text-sm text-error"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          ) : null}

          {saveSuccess ? (
            <div
              role="status"
              className="flex items-start gap-2 border-2 border-success bg-paper p-3 text-sm text-success"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{saveSuccess}</span>
            </div>
          ) : null}

          <div>
            <button
              type="submit"
              disabled={isSaving}
              className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan Event'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
