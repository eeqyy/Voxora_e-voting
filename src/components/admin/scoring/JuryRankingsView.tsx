'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Lock,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { DivisionRankingsResult } from '@/lib/scoring';
import type {
  Contingent,
  ContingentPenalty,
  Division,
  EventConfig,
  JuryCategory,
} from '@/types/domain';

interface JuryRankingsViewProps {
  event: EventConfig;
  division: Division;
  categories: JuryCategory[];
  contingents: Contingent[];
  penalties: ContingentPenalty[];
  rankings: DivisionRankingsResult;
  onPenaltyChanged: () => void;
}

const PENALTY_PRESETS = [5, 10, 25, 50] as const;

export function JuryRankingsView({
  event,
  division,
  categories,
  contingents,
  penalties,
  rankings,
  onPenaltyChanged,
}: JuryRankingsViewProps) {
  const [subTab, setSubTab] = useState<'overall' | 'categories'>('overall');

  const [penaltyContingentId, setPenaltyContingentId] = useState<string>(
    () => contingents[0]?.id ?? ''
  );
  const [penaltyReason, setPenaltyReason] = useState('');
  const [penaltyPoints, setPenaltyPoints] = useState('');
  const [isSavingPenalty, setIsSavingPenalty] = useState(false);
  const [penaltyError, setPenaltyError] = useState<string | null>(null);
  const [penaltySuccess, setPenaltySuccess] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sort_order - b.sort_order),
    [categories]
  );

  const contingentById = useMemo(
    () => new Map(contingents.map((c) => [c.id, c])),
    [contingents]
  );

  const divisionPenalties = useMemo(
    () => penalties.filter((p) => contingentById.has(p.contingent_id)),
    [penalties, contingentById]
  );

  const selectedPenaltyContingentId = contingentById.has(penaltyContingentId)
    ? penaltyContingentId
    : contingents[0]?.id ?? '';

  async function handleAddPenalty(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (event.is_jury_locked || !selectedPenaltyContingentId) {
      return;
    }

    setPenaltyError(null);
    setPenaltySuccess(null);

    const trimmedReason = penaltyReason.trim();
    const parsedPoints = Number.parseInt(penaltyPoints.trim(), 10);

    if (!trimmedReason) {
      setPenaltyError('Alasan pengurangan poin wajib diisi.');
      return;
    }
    if (!/^\d+$/.test(penaltyPoints.trim()) || parsedPoints <= 0) {
      setPenaltyError('Poin penalti harus berupa bilangan bulat lebih dari 0.');
      return;
    }

    setIsSavingPenalty(true);
    try {
      const response = await fetch('/api/admin/penalties', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          contingentId: selectedPenaltyContingentId,
          reason: trimmedReason,
          points: parsedPoints,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setPenaltyError(
          payload?.error ?? `Gagal menambah penalti (HTTP ${response.status}).`
        );
        setIsSavingPenalty(false);
        return;
      }

      setPenaltyReason('');
      setPenaltyPoints('');
      setPenaltySuccess('Penalti pasukan berhasil ditambahkan dan peringkat diperbarui.');
      setIsSavingPenalty(false);
      onPenaltyChanged();
    } catch {
      setPenaltyError('Gagal terhubung ke server saat menyimpan penalti.');
      setIsSavingPenalty(false);
    }
  }

  async function handleDeletePenalty(id: string) {
    if (event.is_jury_locked) {
      return;
    }

    setPenaltyError(null);
    setPenaltySuccess(null);
    setDeletingId(id);

    try {
      const response = await fetch(`/api/admin/penalties?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setPenaltyError(
          payload?.error ?? `Gagal menghapus penalti (HTTP ${response.status}).`
        );
        setDeletingId(null);
        return;
      }

      setConfirmDeleteId(null);
      setDeletingId(null);
      setPenaltySuccess('Penalti berhasil dihapus.');
      onPenaltyChanged();
    } catch {
      setPenaltyError('Gagal terhubung ke server saat menghapus penalti.');
      setDeletingId(null);
    }
  }

  function rankMedalClasses(rank: number): string {
    if (rank === 1) return 'bg-[#F59E0B] text-[#09152E]';
    if (rank === 2) return 'bg-[#CBD5E1] text-[#09152E]';
    if (rank === 3) return 'bg-[#FDBA74] text-[#09152E]';
    return 'bg-paper-2 text-ink';
  }

  return (
    <div className="space-y-6">
      {/* Rankings Section */}
      <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="rankings-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3.5">
          <div>
            <p className="text-xs font-bold tracking-wide text-accent">
              Rekapitulasi Internal Divisi {division}
            </p>
            <h2 id="rankings-heading" className="text-xl font-extrabold text-ink">
              Peringkat Sementara Dewan Juri
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Jenis Peringkat"
            className="flex flex-wrap gap-2 rounded-[10px] bg-paper-2 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'overall'}
              onClick={() => setSubTab('overall')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'overall'
                  ? 'bg-accent text-accent-ink shadow-sm'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              <span>Juara Utama</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'categories'}
              onClick={() => setSubTab('categories')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'categories'
                  ? 'bg-accent text-accent-ink shadow-sm'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Award className="h-4 w-4" aria-hidden="true" />
              <span>Juara per Kategori</span>
            </button>
          </div>
        </div>

        {subTab === 'overall' ? (
          <div className="overflow-x-auto rounded-[12px] border border-rule bg-paper">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule bg-paper-2 text-xs font-bold text-ink-2">
                  <th className="px-3.5 py-3">Peringkat</th>
                  <th className="px-3.5 py-3">Pasukan</th>
                  <th className="px-3.5 py-3 text-right">Slot</th>
                  {sortedCategories.map((cat) => (
                    <th key={cat.id} className="px-3.5 py-3 text-right">
                      {cat.name}
                    </th>
                  ))}
                  <th className="px-3.5 py-3 text-right">Kotor</th>
                  <th className="px-3.5 py-3 text-right">Penalti</th>
                  <th className="px-3.5 py-3 text-right">Akhir</th>
                </tr>
              </thead>
              <tbody>
                {rankings.overallRankings.map((entry) => (
                  <tr
                    key={entry.contingentId}
                    className="border-b border-rule last:border-b-0 odd:bg-plate even:bg-paper"
                  >
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`figure inline-flex min-w-[2.4rem] items-center justify-center rounded-[6px] px-2 py-0.5 text-sm font-extrabold ${rankMedalClasses(
                            entry.rank
                          )}`}
                        >
                          #{entry.rank}
                        </span>
                        {entry.isExactTie ? (
                          <span className="rounded-[5px] bg-accent-soft px-1.5 py-0.5 text-xs font-bold text-accent">
                            Seri
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3.5 py-3">
                      <p className="font-bold text-ink">
                        <span className="figure mr-1.5 text-accent">
                          #{String(entry.displayNumber).padStart(2, '0')}
                        </span>
                        {entry.schoolName}
                      </p>
                      {entry.teamName ? (
                        <p className="text-xs text-muted">{entry.teamName}</p>
                      ) : null}
                    </td>
                    <td className="figure px-3.5 py-3 text-right text-ink-2">
                      {entry.completedSlots}/{entry.juryCount}
                    </td>
                    {sortedCategories.map((cat) => (
                      <td key={cat.id} className="figure px-3.5 py-3 text-right text-ink">
                        {entry.categoryTotals[cat.id] ?? 0}
                      </td>
                    ))}
                    <td className="figure px-3.5 py-3 text-right text-ink-2">
                      {entry.grossScore}
                    </td>
                    <td className="figure px-3.5 py-3 text-right font-bold text-error">
                      {entry.totalPenalty > 0 ? `-${entry.totalPenalty}` : '0'}
                    </td>
                    <td className="figure px-3.5 py-3 text-right text-lg font-extrabold text-ink">
                      {entry.finalScore}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-4">
            {rankings.categoryRankings.length === 0 ? (
              <p className="text-sm text-ink-2">
                Belum ada kategori penilaian juri untuk event ini.
              </p>
            ) : (
              rankings.categoryRankings.map((group) => (
                <div
                  key={group.categoryId}
                  className="space-y-3 rounded-[14px] border border-rule bg-paper p-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-extrabold text-ink">
                      {group.categoryName}
                    </h3>
                    <span className="figure text-xs font-semibold text-muted">
                      Rentang {group.minScore} hingga {group.maxScore} per slot
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-[10px] border border-rule bg-plate">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-rule bg-paper-2 text-xs font-bold text-ink-2">
                          <th className="px-3 py-2.5">Peringkat</th>
                          <th className="px-3 py-2.5">Pasukan</th>
                          <th className="px-3 py-2.5 text-right">Slot Lengkap</th>
                          <th className="px-3 py-2.5 text-right">Total Nilai</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.rankings.map((row) => (
                          <tr
                            key={row.contingentId}
                            className="border-b border-rule last:border-b-0"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`figure inline-flex min-w-[2.2rem] items-center justify-center rounded-[5px] px-1.5 py-0.5 text-xs font-extrabold ${rankMedalClasses(
                                    row.rank
                                  )}`}
                                >
                                  #{row.rank}
                                </span>
                                {row.isExactTie ? (
                                  <span className="rounded-[5px] bg-accent-soft px-1.5 py-0.5 text-xs font-bold text-accent">
                                    Seri
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="figure mr-1.5 font-bold text-accent">
                                #{String(row.displayNumber).padStart(2, '0')}
                              </span>
                              <span className="font-semibold text-ink">
                                {row.schoolName}
                              </span>
                            </td>
                            <td className="figure px-3 py-2.5 text-right text-ink-2">
                              {row.completedSlots}/{event.jury_count}
                            </td>
                            <td className="figure px-3 py-2.5 text-right text-base font-extrabold text-ink">
                              {row.score}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Penalty Management Panel */}
      <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="penalties-heading">
        <div className="border-b border-rule pb-3">
          <p className="text-xs font-bold tracking-wide text-accent">
            Pengurangan Poin Divisi {division}
          </p>
          <h2 id="penalties-heading" className="text-xl font-extrabold text-ink">
            Penalti Pasukan
          </h2>
        </div>

        {penaltyError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[10px] border border-error/50 bg-paper-2 px-3.5 py-2.5 text-sm font-medium text-error"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{penaltyError}</span>
          </div>
        ) : null}

        {penaltySuccess ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[10px] border border-success/50 bg-paper-2 px-3.5 py-2.5 text-sm font-medium text-success"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{penaltySuccess}</span>
          </div>
        ) : null}

        <form
          onSubmit={handleAddPenalty}
          className="space-y-3.5 rounded-[14px] border border-rule bg-paper p-4"
          noValidate
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="penalty-contingent"
                className="block text-sm font-bold text-ink"
              >
                Pasukan
              </label>
              <select
                id="penalty-contingent"
                disabled={event.is_jury_locked || isSavingPenalty}
                value={selectedPenaltyContingentId}
                onChange={(e) => setPenaltyContingentId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-rule bg-plate px-3 py-2 text-sm font-semibold text-ink focus:border-accent disabled:cursor-not-allowed disabled:opacity-55"
              >
                {contingents.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{String(c.display_number).padStart(2, '0')} - {c.school_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="penalty-reason" className="block text-sm font-bold text-ink">
                Alasan pelanggaran (wajib)
              </label>
              <input
                id="penalty-reason"
                type="text"
                disabled={event.is_jury_locked || isSavingPenalty}
                value={penaltyReason}
                onChange={(e) => setPenaltyReason(e.target.value)}
                placeholder="Contoh: Melewati garis batas lapangan"
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-rule bg-plate px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-55"
              />
            </div>

            <div>
              <label htmlFor="penalty-points" className="block text-sm font-bold text-ink">
                Poin pengurangan (wajib)
              </label>
              <input
                id="penalty-points"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                disabled={event.is_jury_locked || isSavingPenalty}
                value={penaltyPoints}
                onChange={(e) => setPenaltyPoints(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="10"
                className="figure mt-1 min-h-[44px] w-full rounded-[10px] border border-rule bg-plate px-3 py-2 text-base font-bold text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-55"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {PENALTY_PRESETS.map((pts) => (
                  <button
                    key={pts}
                    type="button"
                    disabled={event.is_jury_locked || isSavingPenalty}
                    onClick={() => setPenaltyPoints(String(pts))}
                    className="figure rounded-[6px] border border-rule bg-plate px-2 py-0.5 text-xs font-bold text-ink-2 hover:border-accent hover:text-ink disabled:opacity-50"
                  >
                    -{pts}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={event.is_jury_locked || isSavingPenalty}
            aria-disabled={event.is_jury_locked || isSavingPenalty}
            className="btn btn--primary w-full sm:w-auto"
          >
            {event.is_jury_locked ? (
              <Lock className="h-4 w-4" aria-hidden="true" />
            ) : !isSavingPenalty ? (
              <Plus className="h-4 w-4" aria-hidden="true" />
            ) : null}
            <span>
              {event.is_jury_locked
                ? 'Penalti Dikunci'
                : isSavingPenalty
                  ? 'Menyimpan...'
                  : 'Tambah Penalti'}
            </span>
          </button>
        </form>

        {divisionPenalties.length === 0 ? (
          <p className="rounded-[10px] border border-dashed border-rule bg-paper px-3.5 py-3 text-sm text-ink-2">
            Belum ada catatan penalti untuk divisi {division}.
          </p>
        ) : (
          <ul className="space-y-2.5" aria-label="Daftar penalti pasukan">
            {divisionPenalties.map((penalty) => {
              const contingent = contingentById.get(penalty.contingent_id);
              const isConfirming = confirmDeleteId === penalty.id;
              const isDeleting = deletingId === penalty.id;

              return (
                <li
                  key={penalty.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-rule bg-paper px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">
                      <span className="figure mr-1.5 text-accent">
                        #{String(contingent?.display_number ?? 0).padStart(2, '0')}
                      </span>
                      {contingent?.school_name ?? 'Pasukan'}
                    </p>
                    <p className="text-sm text-ink-2">{penalty.reason}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="figure rounded-[6px] border border-error/40 bg-plate px-2.5 py-1 text-sm font-extrabold text-error">
                      -{penalty.points}
                    </span>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={event.is_jury_locked || isDeleting}
                          onClick={() => void handleDeletePenalty(penalty.id)}
                          className="min-h-[44px] rounded-[8px] bg-error px-3 py-1.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          {isDeleting ? 'Menghapus...' : 'Konfirmasi Hapus'}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="btn btn--secondary min-h-[44px] px-3 py-1.5 text-xs"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={event.is_jury_locked}
                        aria-label={`Hapus penalti ${penalty.reason}`}
                        onClick={() => setConfirmDeleteId(penalty.id)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-rule bg-plate text-ink hover:border-error hover:text-error disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
