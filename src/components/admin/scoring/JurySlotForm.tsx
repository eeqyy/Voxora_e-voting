'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileWarning, Lock, Save, Trash2, X } from 'lucide-react';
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

  // Keep selectedContingentId valid when division/event changes
  useEffect(() => {
    const exists = contingents.some((c) => c.id === selectedContingentId);
    if (!exists) {
      setSelectedContingentId(contingents[0]?.id ?? '');
    }
  }, [contingents, selectedContingentId]);

  // Keep selectedSlot within 1..event.jury_count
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

  // Hydrate inputs from localStorage draft (if any) or server values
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

  // Open/close native <dialog> when conflict state changes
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

  function handleScoreChange(category: JuryCategory, rawValue: string) {
    // Allow digits only for numeric mobile entry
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

  function handleNotesChange(rawNotes: string) {
    setNotesInput(rawNotes);
    setSubmitSuccess(null);
    persistDraft(scoreInputs, rawNotes);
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
        // Retain localStorage draft on 400 / 423 / network errors
        setSubmitError(
          payload?.error ?? `Gagal menyimpan nilai (HTTP ${response.status}). Draft tetap aman di perangkat.`
        );
        setIsSubmitting(false);
        return;
      }

      // Clear draft ONLY on HTTP 200 success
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
      // Retain localStorage draft on network error
      setSubmitError('Gagal terhubung ke server. Draft nilai tetap tersimpan di perangkat ini.');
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

  return (
    <div className="space-y-5">
      {/* Contingent Picker */}
      <section className="card p-4 sm:p-5 space-y-3" aria-labelledby="contingent-picker-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="contingent-picker-heading" className="text-base text-ink">
            Pilih Pasukan ({division})
          </h2>
          <span className="figure text-xs text-ink-2">
            {contingents.length} pasukan
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {contingents.map((contingent) => {
            const isSelected = contingent.id === activeContingent.id;
            const doneCount = contingentCompletionMap.get(contingent.id) ?? 0;
            const formattedNo = String(contingent.display_number).padStart(2, '0');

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
                className={`flex min-h-[48px] w-full items-center justify-between gap-3 border-2 border-ink px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                  isSelected
                    ? 'bg-accent text-accent-ink'
                    : 'bg-paper-2 text-ink hover:bg-paper-3'
                }`}
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="figure shrink-0 border-2 border-ink bg-plate px-2 py-0.5 text-sm font-medium text-ink">
                    #{formattedNo}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {contingent.school_name}
                    </p>
                    {contingent.team_name ? (
                      <p className="truncate text-xs opacity-85">
                        {contingent.team_name}
                      </p>
                    ) : null}
                  </div>
                </div>

                <span
                  className={`figure shrink-0 border border-ink px-2 py-0.5 text-xs font-medium ${
                    doneCount === event.jury_count
                      ? 'bg-plate text-success'
                      : 'bg-plate text-ink'
                  }`}
                >
                  {doneCount}/{event.jury_count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Score Input Card */}
      <section className="card p-4 sm:p-6 space-y-5" aria-labelledby="slot-form-heading">
        <div className="border-b-2 border-ink pb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="figure text-xs text-ink-2">
              Pasukan #{String(activeContingent.display_number).padStart(2, '0')} ({division})
            </p>
            <h2 id="slot-form-heading" className="text-lg text-ink">
              {activeContingent.school_name}
            </h2>
            {activeContingent.team_name ? (
              <p className="text-sm text-ink-2">{activeContingent.team_name}</p>
            ) : null}
          </div>

          <div className="border-2 border-ink bg-paper-2 px-3 py-1.5 text-right">
            <p className="text-xs text-ink-2">Total Nilai Slot</p>
            <p className="figure text-xl font-medium text-ink">{liveSlotTotal}</p>
          </div>
        </div>

        {/* Slot Selector Buttons */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">Pilih Slot Dewan Juri</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {slotLabels.map((label, idx) => {
              const slotNum = idx + 1;
              const isSelected = selectedSlot === slotNum;
              const srvStatus = slotStatuses.find((s) => s.slot === slotNum);
              const slotDraftKey = buildDraftKey(event.id, activeContingent.id, slotNum);
              const slotHasDraft = readLocalDraft(slotDraftKey) !== null;

              let badgeLabel = 'Kosong';
              let badgeTone = 'text-ink-2 bg-paper';
              if (slotHasDraft) {
                badgeLabel = 'Draft';
                badgeTone = 'text-accent-ink bg-accent';
              } else if (srvStatus?.isComplete) {
                badgeLabel = 'Terisi';
                badgeTone = 'text-success bg-plate';
              } else if ((srvStatus?.filledCount ?? 0) > 0) {
                badgeLabel = 'Sebagian';
                badgeTone = 'text-ink bg-paper-2';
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
                  className={`flex min-h-[52px] flex-col items-start justify-between gap-1 border-2 border-ink px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                    isSelected
                      ? 'bg-ink text-plate-ink'
                      : 'bg-paper-2 text-ink hover:bg-paper-3'
                  }`}
                >
                  <span className="text-sm font-medium">{label}</span>
                  <span className={`border border-ink px-1.5 py-0.5 text-xs font-medium ${badgeTone}`}>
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
            className="flex flex-wrap items-center justify-between gap-3 border-2 border-ink bg-paper-2 px-3 py-2.5 text-sm"
          >
            <div className="flex items-center gap-2">
              <FileWarning className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
              <span>Draft belum tersimpan di perangkat ini.</span>
            </div>
            <button
              type="button"
              onClick={handleDiscardDraft}
              disabled={isSubmitting}
              className="inline-flex min-h-[44px] items-center gap-1.5 border border-ink bg-plate px-3 py-1.5 text-xs font-medium text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:opacity-55 disabled:cursor-not-allowed"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Buang Draft</span>
            </button>
          </div>
        ) : null}

        {sortedCategories.length === 0 ? (
          <div role="alert" className="border-2 border-error bg-paper-2 p-4 text-sm text-error">
            Event ini belum memiliki kategori penilaian juri. Tambahkan kategori juri di
            pengaturan event terlebih dahulu.
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
            {submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 border-2 border-error bg-paper-2 px-3 py-3 text-sm font-medium text-error"
              >
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            ) : null}

            {submitSuccess ? (
              <div
                role="status"
                className="flex items-start gap-2.5 border-2 border-success bg-paper-2 px-3 py-3 text-sm font-medium text-success"
              >
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{submitSuccess}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sortedCategories.map((category) => {
                const inputId = `score-${category.id}`;
                const errorId = `score-err-${category.id}`;
                const value = scoreInputs[category.id] ?? '';
                const err = fieldErrors[category.id];

                return (
                  <div
                    key={category.id}
                    className="border-2 border-ink bg-paper-2 p-3 space-y-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor={inputId} className="text-sm font-medium text-ink">
                        {category.name} (wajib)
                      </label>
                      <span className="figure text-xs text-ink-2">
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
                      className={`figure min-h-[52px] w-full rounded-none border-2 bg-plate px-3 py-2 text-2xl font-medium text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55 ${
                        err ? 'border-error' : 'border-ink'
                      }`}
                    />

                    <p
                      id={errorId}
                      className={`min-h-[1.25rem] text-xs ${
                        err ? 'font-medium text-error' : 'text-ink-2'
                      }`}
                    >
                      {err ?? `Nilai tersimpan: ${activeSlotStatus?.categoryScores[category.id] ?? 'Belum diisi'}`}
                    </p>
                  </div>
                );
              })}
            </div>

            <div>
              <label htmlFor="jury-notes" className="block text-sm font-medium text-ink">
                Catatan dewan juri (opsional)
              </label>
              <textarea
                id="jury-notes"
                name="notes"
                rows={2}
                disabled={event.is_jury_locked || isSubmitting}
                value={notesInput}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="Catatan teknis penampilan atau pengurangan lapangan"
                className="mt-1.5 min-h-[84px] w-full resize-y rounded-none border-2 border-ink bg-plate px-3 py-2 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
              />
            </div>

            <button
              type="submit"
              disabled={event.is_jury_locked || isSubmitting}
              aria-disabled={event.is_jury_locked || isSubmitting}
              className="btn btn--primary w-full min-h-[48px] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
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
                    ? 'Menyimpan…'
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
        className="m-auto w-[min(92vw,34rem)] border-[3px] border-ink bg-plate p-0 text-ink shadow-[6px_6px_0_var(--color-ink)] backdrop:bg-ink/60"
      >
        {conflict ? (
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b-2 border-ink pb-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0 text-error mt-0.5" aria-hidden="true" />
                <div>
                  <h3 id="conflict-modal-title" className="text-lg text-ink">
                    Konflik Nilai Perangkat Lain
                  </h3>
                  <p className="text-sm text-ink-2">
                    Slot ini baru saja diisi/diubah oleh perangkat lain sebelum Anda
                    menyimpan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog konflik"
                onClick={() => setConflict(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-2 border-ink bg-paper-2 text-ink hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="border-2 border-ink bg-paper-2 p-3">
                <p className="text-xs text-ink-2">Total di Server</p>
                <p className="figure text-xl font-medium text-ink">
                  {conflict.currentTotalScore}
                </p>
              </div>
              <div className="border-2 border-ink bg-paper-2 p-3">
                <p className="text-xs text-ink-2">Total Input Anda</p>
                <p className="figure text-xl font-medium text-ink">
                  {conflict.pendingTotalScore}
                </p>
              </div>
            </div>

            <div className="border-2 border-ink bg-paper p-3 space-y-2">
              <p className="text-xs font-medium text-ink-2">
                Perbandingan Nilai per Kategori
              </p>
              <div className="space-y-1.5 text-sm">
                {sortedCategories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 border-b border-rule pb-1 last:border-b-0 last:pb-0"
                  >
                    <span className="truncate">{cat.name}</span>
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
                className="btn btn--secondary min-h-[44px] px-4 normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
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
                className="btn btn--secondary min-h-[44px] px-4 normal-case focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Gunakan Nilai Server
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  submitScores(
                    conflict.pendingNumericScores,
                    conflict.pendingNotes,
                    true
                  )
                }
                className="btn btn--primary min-h-[44px] px-4 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                {isSubmitting ? 'Menimpa…' : 'Timpa dengan Nilai Saya'}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
