import type {
  Contingent,
  ContingentPenalty,
  Division,
  JuryCategory,
  JuryScore,
} from '@/types/domain';

export interface ScoringCategoryInput {
  id: string;
  name: string;
  minScore: number;
  maxScore: number;
  sortOrder: number;
}

export interface ScoringContingentInput {
  id: string;
  division: Division;
  displayNumber: number;
  schoolName: string;
  teamName?: string | null;
  originCity?: string | null;
  photoUrl?: string | null;
}

export interface ScoringScoreInput {
  contingentId: string;
  juryCategoryId: string;
  jurySlot: number;
  score: number;
  notes?: string | null;
  updatedAt?: string;
}

export interface ScoringPenaltyInput {
  id: string;
  contingentId: string;
  reason: string;
  points: number;
  createdAt?: string;
}

export interface ComputeDivisionRankingsInput {
  division: Division;
  contingents: readonly ScoringContingentInput[];
  categories: readonly ScoringCategoryInput[];
  scores: readonly ScoringScoreInput[];
  penalties: readonly ScoringPenaltyInput[];
  juryCount: number;
}

export interface OverallRankingEntry {
  rank: number;
  contingentId: string;
  displayNumber: number;
  schoolName: string;
  teamName: string | null;
  originCity: string | null;
  categoryTotals: Record<string, number>;
  grossScore: number;
  totalPenalty: number;
  finalScore: number;
  completedSlots: number;
  juryCount: number;
  isExactTie: boolean;
}

export interface CategoryRankingEntry {
  rank: number;
  contingentId: string;
  displayNumber: number;
  schoolName: string;
  teamName: string | null;
  score: number;
  completedSlots: number;
  isExactTie: boolean;
}

export interface CategoryRankingGroup {
  categoryId: string;
  categoryName: string;
  minScore: number;
  maxScore: number;
  sortOrder: number;
  rankings: CategoryRankingEntry[];
}

export interface DivisionRankingsResult {
  division: Division;
  overallRankings: OverallRankingEntry[];
  categoryRankings: CategoryRankingGroup[];
}

export interface ContingentSlotStatus {
  slot: number;
  isComplete: boolean;
  filledCount: number;
  totalCategories: number;
  totalScore: number;
  updatedAt: string | null;
  notes: string | null;
  categoryScores: Record<string, number>;
}

/**
 * Maps Supabase domain rows into normalized inputs for computeDivisionRankings.
 */
export function mapDomainScoringInputs(params: {
  contingents: readonly Contingent[];
  categories: readonly JuryCategory[];
  scores: readonly JuryScore[];
  penalties: readonly ContingentPenalty[];
}): {
  contingents: ScoringContingentInput[];
  categories: ScoringCategoryInput[];
  scores: ScoringScoreInput[];
  penalties: ScoringPenaltyInput[];
} {
  return {
    contingents: params.contingents.map((c) => ({
      id: c.id,
      division: c.division,
      displayNumber: c.display_number,
      schoolName: c.school_name,
      teamName: c.team_name,
      originCity: c.origin_city,
      photoUrl: c.photo_url,
    })),
    categories: params.categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      minScore: cat.min_score,
      maxScore: cat.max_score,
      sortOrder: cat.sort_order,
    })),
    scores: params.scores.map((s) => ({
      contingentId: s.contingent_id,
      juryCategoryId: s.jury_category_id,
      jurySlot: s.jury_slot,
      score: s.score,
      notes: s.notes,
      updatedAt: s.updated_at,
    })),
    penalties: params.penalties.map((p) => ({
      id: p.id,
      contingentId: p.contingent_id,
      reason: p.reason,
      points: p.points,
      createdAt: p.created_at,
    })),
  };
}

/**
 * Computes per-slot completeness and current server values for a contingent across jury slots.
 */
export function computeContingentSlotStatuses(params: {
  contingentId: string;
  categories: readonly Pick<ScoringCategoryInput, 'id'>[];
  scores: readonly ScoringScoreInput[];
  juryCount: number;
}): ContingentSlotStatus[] {
  const categoryIds = new Set(params.categories.map((c) => c.id));
  const totalCategories = params.categories.length;

  return Array.from({ length: Math.max(0, params.juryCount) }, (_, idx) => {
    const slot = idx + 1;
    const slotRows = params.scores.filter(
      (s) =>
        s.contingentId === params.contingentId &&
        s.jurySlot === slot &&
        categoryIds.has(s.juryCategoryId)
    );

    const categoryScores: Record<string, number> = {};
    let totalScore = 0;
    let maxUpdatedAt: string | null = null;
    let notes: string | null = null;

    for (const row of slotRows) {
      categoryScores[row.juryCategoryId] = row.score;
      totalScore += row.score;
      if (row.updatedAt && (!maxUpdatedAt || row.updatedAt > maxUpdatedAt)) {
        maxUpdatedAt = row.updatedAt;
      }
      if (row.notes && !notes) {
        notes = row.notes;
      }
    }

    const filledCount = Object.keys(categoryScores).length;
    const isComplete = totalCategories > 0 && filledCount === totalCategories;

    return {
      slot,
      isComplete,
      filledCount,
      totalCategories,
      totalScore,
      updatedAt: maxUpdatedAt,
      notes,
      categoryScores,
    };
  });
}

function areOverallEntriesEqual(
  a: Pick<OverallRankingEntry, 'finalScore' | 'categoryTotals'>,
  b: Pick<OverallRankingEntry, 'finalScore' | 'categoryTotals'>,
  sortedCategories: readonly ScoringCategoryInput[]
): boolean {
  if (a.finalScore !== b.finalScore) {
    return false;
  }
  for (const cat of sortedCategories) {
    if ((a.categoryTotals[cat.id] ?? 0) !== (b.categoryTotals[cat.id] ?? 0)) {
      return false;
    }
  }
  return true;
}

/**
 * Computes division-isolated overall and per-category rankings with sequential category tie-breaking.
 */
export function computeDivisionRankings(
  input: ComputeDivisionRankingsInput
): DivisionRankingsResult {
  const sortedCategories = [...input.categories].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.name.localeCompare(b.name);
  });

  const divisionContingents = input.contingents
    .filter((c) => c.division === input.division)
    .sort((a, b) => a.displayNumber - b.displayNumber);

  const contingentIds = new Set(divisionContingents.map((c) => c.id));
  const categoryIds = new Set(sortedCategories.map((c) => c.id));

  // Deduplicate scores by (contingentId, jurySlot, juryCategoryId) for valid slots & active categories
  const scoreMap = new Map<string, number>();
  for (const entry of input.scores) {
    if (
      !contingentIds.has(entry.contingentId) ||
      !categoryIds.has(entry.juryCategoryId) ||
      entry.jurySlot < 1 ||
      entry.jurySlot > input.juryCount
    ) {
      continue;
    }
    scoreMap.set(
      `${entry.contingentId}:${entry.jurySlot}:${entry.juryCategoryId}`,
      entry.score
    );
  }

  const penaltyByContingent = new Map<string, number>();
  for (const penalty of input.penalties) {
    if (!contingentIds.has(penalty.contingentId)) {
      continue;
    }
    penaltyByContingent.set(
      penalty.contingentId,
      (penaltyByContingent.get(penalty.contingentId) ?? 0) + penalty.points
    );
  }

  const rawEntries: Omit<OverallRankingEntry, 'rank' | 'isExactTie'>[] =
    divisionContingents.map((contingent) => {
      const categoryTotals: Record<string, number> = {};
      for (const cat of sortedCategories) {
        categoryTotals[cat.id] = 0;
      }

      let completedSlots = 0;
      for (let slot = 1; slot <= input.juryCount; slot++) {
        let filledInSlot = 0;
        for (const cat of sortedCategories) {
          const val = scoreMap.get(`${contingent.id}:${slot}:${cat.id}`);
          if (val !== undefined) {
            filledInSlot += 1;
            categoryTotals[cat.id] += val;
          }
        }
        if (sortedCategories.length > 0 && filledInSlot === sortedCategories.length) {
          completedSlots += 1;
        }
      }

      const grossScore = Object.values(categoryTotals).reduce((sum, n) => sum + n, 0);
      const totalPenalty = penaltyByContingent.get(contingent.id) ?? 0;
      const finalScore = grossScore - totalPenalty;

      return {
        contingentId: contingent.id,
        displayNumber: contingent.displayNumber,
        schoolName: contingent.schoolName,
        teamName: contingent.teamName ?? null,
        originCity: contingent.originCity ?? null,
        categoryTotals,
        grossScore,
        totalPenalty,
        finalScore,
        completedSlots,
        juryCount: input.juryCount,
      };
    });

  const sortedOverall = [...rawEntries].sort((a, b) => {
    if (b.finalScore !== a.finalScore) {
      return b.finalScore - a.finalScore;
    }
    for (const cat of sortedCategories) {
      const diff = (b.categoryTotals[cat.id] ?? 0) - (a.categoryTotals[cat.id] ?? 0);
      if (diff !== 0) {
        return diff;
      }
    }
    return a.displayNumber - b.displayNumber;
  });

  const overallRankings: OverallRankingEntry[] = sortedOverall.map((entry, idx) => {
    const prev = idx > 0 ? sortedOverall[idx - 1] : null;
    const next = idx < sortedOverall.length - 1 ? sortedOverall[idx + 1] : null;
    const tiedWithPrev = prev !== null && areOverallEntriesEqual(entry, prev, sortedCategories);
    const tiedWithNext = next !== null && areOverallEntriesEqual(entry, next, sortedCategories);

    return {
      ...entry,
      rank: idx + 1,
      isExactTie: tiedWithPrev || tiedWithNext,
    };
  });

  // Assign shared competition ranks for exact ties
  for (let i = 1; i < overallRankings.length; i++) {
    if (areOverallEntriesEqual(overallRankings[i], overallRankings[i - 1], sortedCategories)) {
      overallRankings[i].rank = overallRankings[i - 1].rank;
    }
  }

  const categoryRankings: CategoryRankingGroup[] = sortedCategories.map((cat) => {
    const sortedForCategory = [...rawEntries].sort((a, b) => {
      const diff = (b.categoryTotals[cat.id] ?? 0) - (a.categoryTotals[cat.id] ?? 0);
      if (diff !== 0) {
        return diff;
      }
      return a.displayNumber - b.displayNumber;
    });

    const rankings: CategoryRankingEntry[] = sortedForCategory.map((entry, idx) => {
      const score = entry.categoryTotals[cat.id] ?? 0;
      const prevScore =
        idx > 0 ? (sortedForCategory[idx - 1].categoryTotals[cat.id] ?? 0) : null;
      const nextScore =
        idx < sortedForCategory.length - 1
          ? (sortedForCategory[idx + 1].categoryTotals[cat.id] ?? 0)
          : null;

      return {
        rank: idx + 1,
        contingentId: entry.contingentId,
        displayNumber: entry.displayNumber,
        schoolName: entry.schoolName,
        teamName: entry.teamName,
        score,
        completedSlots: entry.completedSlots,
        isExactTie: score === prevScore || score === nextScore,
      };
    });

    for (let i = 1; i < rankings.length; i++) {
      if (rankings[i].score === rankings[i - 1].score) {
        rankings[i].rank = rankings[i - 1].rank;
      }
    }

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      minScore: cat.minScore,
      maxScore: cat.maxScore,
      sortOrder: cat.sortOrder,
      rankings,
    };
  });

  return {
    division: input.division,
    overallRankings,
    categoryRankings,
  };
}
