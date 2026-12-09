'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Lock,
  Minus,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { computeContingentSlotStatuses, mapDomainScoringInputs } from '@/lib/scoring';
import type {
  Contingent,
  Division,
  EventConfig,
  JuryCategory,
  JuryScore,
} from '@/types/domain';

interface DraftPayload {
  scores: Record<string, string>;
  notes: string;
  baseUpdatedAt: string | null;
  savedAt: string;
}

interface ConflictState {
  currentUpdatedAt: string | null;
  currentTotalScore: number;
  currentScores: Record<string, number>;
  currentNotes: string | null;
  pendingNumericScores: Record<string, number>;
  pendingTotalScore: number;
  pendingNotes: string | null;
}

interface JurySlotFormProps {
  event: EventConfig;
  division: Division;
  categories: JuryCategory[];
  contingents: Contingent[];
  scores: JuryScore[];
  onScoreSaved: () => void;
}

function buildDraftKey(eventId: string, contingentId: string, slot: number): string {
  return `draft:${eventId}:${contingentId}:${slot}`;
}

function readLocalDraft(key: string): DraftPayload | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<DraftPayload>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.scores &&
      typeof parsed.scores === 'object'
    ) {
      return {
        scores: parsed.scores as Record<string, string>,
        notes: typeof parsed.notes === 'string' ? parsed.notes : '',
        baseUpdatedAt:
          typeof parsed.baseUpdatedAt === 'string' ? parsed.baseUpdatedAt : null,
        savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLocalDraft(key: string, payload: DraftPayload): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function removeLocalDraft(key: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export function JurySlotForm({
  event,
  division,
  categories,
  contingents,
  scores,
  onScoreSaved,
}: JurySlotFormProps) {
  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sort_order - b.sort_order),
    [categories]
  );

  const mappedInputs = useMemo(
    () =>
      mapDomainScoringInputs({
        contingents,
        categories: sortedCategories,
        scores,
        penalties: [],
      }),
    [contingents, sortedCategories, scores]
  );

  const [selectedContingentId, setSelectedContingentId] = useState<string>(
    () => contingents[0]?.id ?? ''
  );
  const [selectedSlot, setSelectedSlot] = useState<number>(1);
  const [scoreInputs, setScoreInputs] = useState<Record<string, string>>({});
  const [notesInput, setNotesInput] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const [draftBaseUpdatedAt, setDraftBaseUpdatedAt] = useState<string | null>(null);
  const [resetCounter, setResetCounter] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const exists = contingents.some((c) => c.id === selectedContingentId);
    if (!exists) {
      setSelectedContingentId(contingents[0]?.id ?? '');
    }
  }, [contingents, selectedContingentId]);

  useEffect(() => {
    if (selectedSlot > event.jury_count || selectedSlot < 1) {
      setSelectedSlot(1);
    }
  }, [event.jury_count, selectedSlot]);

  const activeContingent = useMemo(
    () => contingents.find((c) => c.id === selectedContingentId) ?? contingents[0] ?? null,
    [contingents, selectedContingentId]
  );

  const contingentCompletionMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of contingents) {
      const statuses = computeContingentSlotStatuses({
        contingentId: c.id,
        categories: mappedInputs.categories,
        scores: mappedInputs.scores,
        juryCount: event.jury_count,
      });
      map.set(
        c.id,
        statuses.filter((s) => s.isComplete).length
      );
    }
    return map;
  }, [contingents, mappedInputs.categories, mappedInputs.scores, event.jury_count]);

  const slotStatuses = useMemo(() => {
    if (!activeContingent) {
      return [];
    }
    return computeContingentSlotStatuses({
      contingentId: activeContingent.id,
      categories: mappedInputs.categories,
      scores: mappedInputs.scores,
      juryCount: event.jury_count,
    });
  }, [activeContingent, mappedInputs.categories, mappedInputs.scores, event.jury_count]);

  const activeSlotStatus = useMemo(
    () => slotStatuses.find((s) => s.slot === selectedSlot) ?? null,
    [slotStatuses, selectedSlot]
  );

  const activeDraftKey = activeContingent
    ? buildDraftKey(event.id, activeContingent.id, selectedSlot)
    : null;

  useEffect(() => {
    if (!activeContingent || !activeDraftKey) {
      return;
    }

    setFieldErrors({});
    setSubmitError(null);

    const existingDraft = readLocalDraft(activeDraftKey);
    if (existingDraft) {
      const hydratedScores: Record<string, string> = {};
      for (const cat of sortedCategories) {
        const draftVal = existingDraft.scores[cat.id];
        if (typeof draftVal === 'string') {
          hydratedScores[cat.id] = draftVal;
        } else {
          const srv = activeSlotStatus?.categoryScores[cat.id];
          hydratedScores[cat.id] = srv !== undefined ? String(srv) : '';
        }
      }
      setScoreInputs(hydratedScores);
      setNotesInput(existingDraft.notes);
      setHasLocalDraft(true);
      setDraftBaseUpdatedAt(existingDraft.baseUpdatedAt ?? null);
      return;
    }

    const serverScores: Record<string, string> = {};
    for (const cat of sortedCategories) {
      const srv = activeSlotStatus?.categoryScores[cat.id];
      serverScores[cat.id] = srv !== undefined ? String(srv) : '';
    }
    setScoreInputs(serverScores);
    setNotesInput(activeSlotStatus?.notes ?? '');
    setHasLocalDraft(false);
    setDraftBaseUpdatedAt(activeSlotStatus?.updatedAt ?? null);
  }, [
    activeContingent,
    activeDraftKey,
    activeSlotStatus,
    sortedCategories,
    resetCounter,
  ]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (conflict && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (!conflict && dialog.open) {
      dialog.close();
    }
  }, [conflict]);

  function persistDraft(nextScores: Record<string, string>, nextNotes: string) {
    if (!activeDraftKey) {
      return;
    }
    const baseUpdatedAt = hasLocalDraft
      ? draftBaseUpdatedAt
      : (activeSlotStatus?.updatedAt ?? null);

    if (!hasLocalDraft) {
      setDraftBaseUpdatedAt(baseUpdatedAt);
      setHasLocalDraft(true);
    }

    writeLocalDraft(activeDraftKey, {
      scores: nextScores,
      notes: nextNotes,
      baseUpdatedAt,
      savedAt: new Date().toISOString(),
    });
  }

  function validateCategoryField(category: JuryCategory, rawValue: string): string | null {
    if (rawValue.trim() === '') {
      return `Nilai ${category.name} wajib diisi.`;
    }
    if (!/^\d+$/.test(rawValue.trim())) {
      return `Nilai ${category.name} harus berupa bilangan bulat.`;
    }
    const parsed = Number.parseInt(rawValue, 10);
    if (parsed < category.min_score || parsed > category.max_score) {
      return `Nilai ${category.name} harus antara ${category.min_score} dan ${category.max_score}.`;
    }
    return null;
  }

  function handleScoreChange(category: JuryCategory, rawValue: string) {
    const sanitized = rawValue.replace(/[^0-9]/g, '');
    const nextScores = { ...scoreInputs, [category.id]: sanitized };
    setScoreInputs(nextScores);
    setSubmitSuccess(null);
    setSubmitError(null);

    const err = validateCategoryField(category, sanitized);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (err) {
        copy[category.id] = err;
      } else {
        delete copy[category.id];
      }
      return copy;
    });

    persistDraft(nextScores, notesInput);
  }

  function handleStepScore(category: JuryCategory, delta: number) {
    if (event.is_jury_locked || isSubmitting) return;
    const raw = scoreInputs[category.id] ?? '';
    const current =
      raw && /^\d+$/.test(raw)
        ? Number.parseInt(raw, 10)
        : Math.round((category.min_score + category.max_score) / 2);
    const clamped = Math.min(
      category.max_score,
      Math.max(category.min_score, current + delta)
    );
    handleScoreChange(category, String(clamped));
  }

  function handleNotesChange(rawNotes: string) {
    setNotesInput(rawNotes);
    setSubmitSuccess(null);
    persistDraft(scoreInputs, rawNotes);
  }

  function handleDiscardDraft() {
    if (!activeDraftKey) {
      return;
    }
    removeLocalDraft(activeDraftKey);
    setHasLocalDraft(false);
    setDraftBaseUpdatedAt(activeSlotStatus?.updatedAt ?? null);
    setSubmitError(null);
    setSubmitSuccess(null);
    setResetCounter((c) => c + 1);
  }

  const liveSlotTotal = useMemo(() => {
    let sum = 0;
    for (const cat of sortedCategories) {
      const raw = scoreInputs[cat.id];
      if (raw && /^\d+$/.test(raw)) {
        sum += Number.parseInt(raw, 10);
      }
    }
    return sum;
  }, [scoreInputs, sortedCategories]);

  const maxPossibleSlotTotal = useMemo(
    () => sortedCategories.reduce((acc, cat) => acc + cat.max_score, 0),
    [sortedCategories]
  );

  async function submitScores(
    numericScores: Record<string, number>,
    notesValue: string | null,
    forceOverwrite: boolean
  ) {
    if (!activeContingent || !activeDraftKey) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    try {
      const expectedUpdatedAt = hasLocalDraft
        ? draftBaseUpdatedAt
        : (activeSlotStatus?.updatedAt ?? null);

      const response = await fetch('/api/admin/scoring', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          contingentId: activeContingent.id,
          jurySlot: selectedSlot,
          scores: numericScores,
          notes: notesValue,
          expectedUpdatedAt,
          forceOverwrite,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (response.status === 409 && payload?.code === 'SCORE_CONFLICT') {
        const pendingTotal = Object.values(numericScores).reduce((a, b) => a + b, 0);
        setConflict({
          currentUpdatedAt: payload.currentUpdatedAt ?? payload.current_updated_at ?? null,
          currentTotalScore: payload.currentTotalScore ?? payload.current_total_score ?? 0,
          currentScores: (payload.currentScores as Record<string, number>) ?? {},
          currentNotes: (payload.currentNotes as string | null) ?? null,
          pendingNumericScores: numericScores,
          pendingTotalScore: pendingTotal,
          pendingNotes: notesValue,
        });
        setIsSubmitting(false);
        return;
      }

      if (!response.ok || !payload?.ok) {
        setSubmitError(
          payload?.error ??
            `Gagal menyimpan nilai (HTTP ${response.status}). Draft tetap aman di perangkat.`
        );
        setIsSubmitting(false);
        return;
      }

      removeLocalDraft(activeDraftKey);
      setHasLocalDraft(false);
      setDraftBaseUpdatedAt(payload.updatedAt ?? null);
      setConflict(null);
      setResetCounter((c) => c + 1);
      setSubmitSuccess(
        `Nilai slot ${event.jury_slot_labels[selectedSlot - 1] ?? `Juri ${selectedSlot}`} tersimpan (Total: ${payload.totalSlotScore ?? liveSlotTotal}).`
      );
      setIsSubmitting(false);
      onScoreSaved();
    } catch {
      setSubmitError(
        'Gagal terhubung ke server. Draft nilai tetap tersimpan di perangkat ini.'
      );
      setIsSubmitting(false);
    }
  }

  async function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (event.is_jury_locked || sortedCategories.length === 0) {
      return;
    }

    const errors: Record<string, string> = {};
    const numericScores: Record<string, number> = {};

    for (const cat of sortedCategories) {
      const raw = scoreInputs[cat.id] ?? '';
      const err = validateCategoryField(cat, raw);
      if (err) {
        errors[cat.id] = err;
      } else {
        numericScores[cat.id] = Number.parseInt(raw.trim(), 10);
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setSubmitError('Lengkapi seluruh kategori penilaian dengan angka sesuai rentang.');
      return;
    }

    const trimmedNotes = notesInput.trim();
    await submitScores(
      numericScores,
      trimmedNotes.length > 0 ? trimmedNotes : null,
      false
    );
  }

  const slotLabels = Array.from({ length: event.jury_count }, (_, idx) => {
    const label = event.jury_slot_labels[idx]?.trim();
    return label && label.length > 0 ? label : `Juri ${idx + 1}`;
  });

  if (!activeContingent) {
    return null;
  }

  const slotTotalRatio =
    maxPossibleSlotTotal > 0
      ? Math.min(1, Math.max(0, liveSlotTotal / maxPossibleSlotTotal))
      : 0;

  return (
    <div className="space-y-5">
      {/* Contingent Picker */}
      <section
        className="card space-y-3.5 p-4 sm:p-5"
        aria-labelledby="contingent-picker-heading"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-2.5">
          <div>
            <p className="text-xs font-bold tracking-wide text-accent">
              Daftar Tampil Lapangan
            </p>
            <h2 id="contingent-picker-heading" className="text-lg font-extrabold text-ink">
              Pilih Pasukan ({division})
            </h2>
          </div>
          <span className="figure rounded-[6px] bg-paper-2 px-2.5 py-1 text-xs font-bold text-ink-2">
            {contingents.length} pasukan
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {contingents.map((contingent) => {
            const isSelected = contingent.id === activeContingent.id;
            const doneCount = contingentCompletionMap.get(contingent.id) ?? 0;
            const formattedNo = String(contingent.display_number).padStart(2, '0');
            const isAllDone = doneCount === event.jury_count;

            return (
              <button
                key={contingent.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedContingentId(contingent.id);
                  setSubmitSuccess(null);
                  setSubmitError(null);
                }}
                className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-[12px] border px-3.5 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-accent bg-accent text-accent-ink shadow-sm'
                    : 'border-rule bg-paper text-ink hover:border-accent hover:bg-paper-2'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`figure shrink-0 rounded-[6px] px-2 py-0.5 text-sm font-extrabold ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-accent-soft text-accent'
                    }`}
                  >
                    #{formattedNo}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{contingent.school_name}</p>
                    {contingent.team_name ? (
                      <p className="truncate text-xs opacity-85">{contingent.team_name}</p>
                    ) : null}
                  </div>
                </div>

                <span
                  className={`figure shrink-0 rounded-[6px] px-2 py-0.5 text-xs font-extrabold ${
                    isSelected
                      ? 'bg-white text-[#09152E]'
                      : isAllDone
                        ? 'bg-accent-soft text-success'
                        : 'bg-paper-2 text-ink-2'
                  }`}
                >
                  {doneCount}/{event.jury_count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tactile Score Input Card */}
      <section className="card space-y-5 p-4 sm:p-6" aria-labelledby="slot-form-heading">
        <div className="arena-hero rounded-[14px] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center rounded-[5px] bg-white/15 px-2.5 py-0.5 text-xs font-bold text-[#FDE68A]">
                Pasukan #{String(activeContingent.display_number).padStart(2, '0')} ·{' '}
                {division}
              </span>
              <h2
                id="slot-form-heading"
                className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl"
              >
                {activeContingent.school_name}
              </h2>
              {activeContingent.team_name ? (
                <p className="text-xs text-blue-200">{activeContingent.team_name}</p>
              ) : null}
            </div>

            <div className="rounded-[10px] border border-white/20 bg-[#040C1F]/70 px-4 py-2 text-right">
              <p className="text-xs font-semibold text-blue-200">Total Nilai Slot</p>
              <p className="figure text-2xl font-extrabold text-white">
                {liveSlotTotal}
                {maxPossibleSlotTotal > 0 ? (
                  <span className="ml-1 text-xs font-semibold text-blue-300">
                    / {maxPossibleSlotTotal}
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {maxPossibleSlotTotal > 0 ? (
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full origin-left rounded-full bg-[#FBBF24] transition-transform duration-200"
                style={{ transform: `scaleX(${slotTotalRatio})` }}
              />
            </div>
          ) : null}
        </div>

        {/* Slot Selector Buttons */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-ink">Pilih Slot Dewan Juri</p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {slotLabels.map((label, idx) => {
              const slotNum = idx + 1;
              const isSelected = selectedSlot === slotNum;
              const srvStatus = slotStatuses.find((s) => s.slot === slotNum);
              const slotDraftKey = buildDraftKey(event.id, activeContingent.id, slotNum);
              const slotHasDraft = readLocalDraft(slotDraftKey) !== null;

              let badgeLabel = 'Kosong';
              let badgeTone = isSelected
                ? 'bg-white/20 text-white'
                : 'bg-paper-2 text-muted';
              if (slotHasDraft) {
                badgeLabel = 'Draft';
                badgeTone = 'bg-gold-bright text-[#09152E]';
              } else if (srvStatus?.isComplete) {
                badgeLabel = 'Terisi';
                badgeTone = isSelected
                  ? 'bg-[#34D399] text-[#09152E]'
                  : 'bg-accent-soft text-success';
              } else if ((srvStatus?.filledCount ?? 0) > 0) {
                badgeLabel = 'Sebagian';
                badgeTone = isSelected
                  ? 'bg-white/25 text-white'
                  : 'bg-paper-3 text-ink';
              }

              return (
                <button
                  key={slotNum}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedSlot(slotNum);
                    setSubmitSuccess(null);
                    setSubmitError(null);
                  }}
                  className={`flex min-h-[56px] flex-col items-start justify-between gap-1.5 rounded-[12px] border px-3.5 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-accent bg-accent text-accent-ink shadow-sm'
                      : 'border-rule bg-paper text-ink hover:border-accent hover:bg-paper-2'
                  }`}
                >
                  <span className="text-sm font-bold">{label}</span>
                  <span
                    className={`rounded-[5px] px-2 py-0.5 text-[11px] font-bold ${badgeTone}`}
                  >
                    {badgeLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Local Draft Indicator */}
        {hasLocalDraft ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-gold-bright/60 bg-gold-surface/40 px-3.5 py-2.5 text-sm"
          >
            <div className="flex items-center gap-2 font-medium text-ink">
              <FileWarning className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
              <span>Draft belum tersimpan ke server pada perangkat ini.</span>
            </div>
            <button
              type="button"
              onClick={handleDiscardDraft}
              disabled={isSubmitting}
              className="btn btn--secondary min-h-[40px] px-3 py-1.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Buang Draft</span>
            </button>
          </div>
        ) : null}

        {sortedCategories.length === 0 ? (
          <div
            role="alert"
            className="rounded-[12px] border border-error/40 bg-paper-2 p-4 text-sm text-error"
          >
            Event ini belum memiliki kategori penilaian juri. Tambahkan kategori juri di
            pengaturan event terlebih dahulu.
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
            {submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[12px] border border-error/50 bg-paper-2 px-3.5 py-3 text-sm font-medium text-error"
              >
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            ) : null}

            {submitSuccess ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[12px] border border-success/50 bg-paper-2 px-3.5 py-3 text-sm font-medium text-success"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{submitSuccess}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sortedCategories.map((category) => {
                const inputId = `score-${category.id}`;
                const errorId = `score-err-${category.id}`;
                const value = scoreInputs[category.id] ?? '';
                const err = fieldErrors[category.id];
                const parsedNum =
                  value && /^\d+$/.test(value) ? Number.parseInt(value, 10) : null;
                const rangeSpan = Math.max(1, category.max_score - category.min_score);
                const barRatio =
                  parsedNum !== null
                    ? Math.min(
                        1,
                        Math.max(0, (parsedNum - category.min_score) / rangeSpan)
                      )
                    : 0;

                return (
                  <div
                    key={category.id}
                    className={`space-y-2.5 rounded-[14px] border bg-paper p-3.5 ${
                      err ? 'border-error' : 'border-rule'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor={inputId} className="text-sm font-bold text-ink">
                        {category.name} (wajib)
                      </label>
                      <span className="figure rounded-[5px] bg-paper-2 px-2 py-0.5 text-xs font-semibold text-muted">
                        {category.min_score} s.d. {category.max_score}
                      </span>
                    </div>

                    <input
                      id={inputId}
                      name={inputId}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-required="true"
                      aria-invalid={Boolean(err)}
                      aria-describedby={err ? errorId : undefined}
                      disabled={event.is_jury_locked || isSubmitting}
                      value={value}
                      onChange={(e) => handleScoreChange(category, e.target.value)}
                      placeholder={`${category.min_score} s.d. ${category.max_score}`}
                      className={`figure min-h-[52px] w-full rounded-[10px] border bg-plate px-3.5 py-2 text-2xl font-extrabold text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-55 ${
                        err ? 'border-error' : 'border-rule'
                      }`}
                    />

                    {/* Tactile Mobile Quick-Tap Steppers */}
                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        disabled={event.is_jury_locked || isSubmitting}
                        onClick={() => handleStepScore(category, -5)}
                        aria-label={`Kurangi 5 poin ${category.name}`}
                        className="figure inline-flex min-h-[38px] items-center justify-center rounded-[8px] border border-rule bg-plate text-xs font-bold text-ink-2 hover:border-accent hover:bg-paper-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        disabled={event.is_jury_locked || isSubmitting}
                        onClick={() => handleStepScore(category, -1)}
                        aria-label={`Kurangi 1 poin ${category.name}`}
                        className="figure inline-flex min-h-[38px] items-center justify-center gap-0.5 rounded-[8px] border border-rule bg-plate text-xs font-bold text-ink-2 hover:border-accent hover:bg-paper-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />1
                      </button>
                      <button
                        type="button"
                        disabled={event.is_jury_locked || isSubmitting}
                        onClick={() => handleStepScore(category, 1)}
                        aria-label={`Tambah 1 poin ${category.name}`}
                        className="figure inline-flex min-h-[38px] items-center justify-center gap-0.5 rounded-[8px] border border-rule bg-plate text-xs font-bold text-ink-2 hover:border-accent hover:bg-paper-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />1
                      </button>
                      <button
                        type="button"
                        disabled={event.is_jury_locked || isSubmitting}
                        onClick={() => handleStepScore(category, 5)}
                        aria-label={`Tambah 5 poin ${category.name}`}
                        className="figure inline-flex min-h-[38px] items-center justify-center rounded-[8px] border border-rule bg-plate text-xs font-bold text-ink-2 hover:border-accent hover:bg-paper-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        +5
                      </button>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-3">
                      <div
                        className={`h-full origin-left rounded-full transition-transform duration-200 ${
                          err ? 'bg-error' : 'bg-accent'
                        }`}
                        style={{ transform: `scaleX(${barRatio})` }}
                      />
                    </div>

                    <p
                      id={errorId}
                      className={`min-h-[1.25rem] text-xs ${
                        err ? 'font-semibold text-error' : 'text-muted'
                      }`}
                    >
                      {err ??
                        `Nilai tersimpan: ${activeSlotStatus?.categoryScores[category.id] ?? 'Belum diisi'}`}
                    </p>
                  </div>
                );
              })}
            </div>

            <div>
              <label htmlFor="jury-notes" className="block text-sm font-bold text-ink">
                Catatan dewan juri (opsional)
              </label>
              <textarea
                id="jury-notes"
                name="notes"
                rows={2}
                disabled={event.is_jury_locked || isSubmitting}
                value={notesInput}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="Catatan teknis penampilan atau evaluasi barisan"
                className="mt-1.5 min-h-[84px] w-full resize-y rounded-[10px] border border-rule bg-plate px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-55"
              />
            </div>

            <button
              type="submit"
              disabled={event.is_jury_locked || isSubmitting}
              aria-disabled={event.is_jury_locked || isSubmitting}
              className="btn btn--primary min-h-[48px] w-full text-base font-bold"
            >
              {event.is_jury_locked ? (
                <Lock className="h-4 w-4" aria-hidden="true" />
              ) : !isSubmitting ? (
                <Save className="h-4 w-4" aria-hidden="true" />
              ) : null}
              <span>
                {event.is_jury_locked
                  ? 'Penilaian Dikunci'
                  : isSubmitting
                    ? 'Menyimpan...'
                    : `Simpan Nilai ${slotLabels[selectedSlot - 1]}`}
              </span>
            </button>
          </form>
        )}
      </section>

      {/* HTTP 409 Overwrite Conflict Dialog */}
      <dialog
        ref={dialogRef}
        aria-labelledby="conflict-modal-title"
        onCancel={(e) => {
          e.preventDefault();
          setConflict(null);
        }}
        className="m-auto w-[min(92vw,34rem)] rounded-[16px] border border-rule bg-plate p-0 text-ink shadow-2xl backdrop:bg-[#040A18]/75"
      >
        {conflict ? (
          <div className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3 border-b border-rule pb-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-error"
                  aria-hidden="true"
                />
                <div>
                  <h3 id="conflict-modal-title" className="text-lg font-extrabold text-ink">
                    Konflik Nilai Perangkat Lain
                  </h3>
                  <p className="text-sm text-ink-2">
                    Slot ini baru saja diisi atau diubah oleh perangkat lain sebelum Anda
                    menyimpan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog konflik"
                onClick={() => setConflict(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-rule bg-paper-2 text-ink hover:bg-paper-3"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-[10px] border border-rule bg-paper-2 p-3">
                <p className="text-xs font-medium text-muted">Total di Server</p>
                <p className="figure text-xl font-extrabold text-ink">
                  {conflict.currentTotalScore}
                </p>
              </div>
              <div className="rounded-[10px] border border-accent/40 bg-accent-soft/60 p-3">
                <p className="text-xs font-medium text-accent">Total Input Anda</p>
                <p className="figure text-xl font-extrabold text-ink">
                  {conflict.pendingTotalScore}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-[10px] border border-rule bg-paper p-3">
              <p className="text-xs font-bold text-muted">
                Perbandingan Nilai per Kategori
              </p>
              <div className="space-y-1.5 text-sm">
                {sortedCategories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 border-b border-rule pb-1 last:border-b-0 last:pb-0"
                  >
                    <span className="truncate font-medium">{cat.name}</span>
                    <span className="figure shrink-0 text-xs text-ink-2">
                      Server: {conflict.currentScores[cat.id] ?? '-'} / Anda:{' '}
                      {conflict.pendingNumericScores[cat.id]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConflict(null)}
                className="btn btn--secondary px-4"
              >
                Pertahankan Draft
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  if (activeDraftKey) {
                    removeLocalDraft(activeDraftKey);
                  }
                  setHasLocalDraft(false);
                  setDraftBaseUpdatedAt(activeSlotStatus?.updatedAt ?? null);
                  setConflict(null);
                  setResetCounter((c) => c + 1);
                  onScoreSaved();
                }}
                className="btn btn--secondary px-4"
              >
                Gunakan Nilai Server
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  void submitScores(
                    conflict.pendingNumericScores,
                    conflict.pendingNotes,
                    true
                  )
                }
                className="btn btn--primary px-4"
              >
                {isSubmitting ? 'Menimpa...' : 'Timpa dengan Nilai Saya'}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
