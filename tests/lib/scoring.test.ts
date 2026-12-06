import { describe, it, expect } from 'vitest';
import {
  computeContingentSlotStatuses,
  computeDivisionRankings,
  mapDomainScoringInputs,
} from '@/lib/scoring';

describe('computeDivisionRankings', () => {
  it('separates SMP and SMA, subtracts penalties, and breaks ties by category sortOrder', () => {
    const result = computeDivisionRankings({
      division: 'SMA',
      juryCount: 3,
      categories: [
        { id: 'pbb', name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
        { id: 'danton', name: 'Danton', minScore: 0, maxScore: 100, sortOrder: 2 },
      ],
      contingents: [
        { id: 'sma-1', division: 'SMA', displayNumber: 1, schoolName: 'SMAN 1' },
        { id: 'sma-2', division: 'SMA', displayNumber: 2, schoolName: 'SMAN 2' },
        { id: 'smp-1', division: 'SMP', displayNumber: 1, schoolName: 'SMPN 1' },
      ],
      scores: [
        { contingentId: 'sma-1', juryCategoryId: 'pbb', jurySlot: 1, score: 85, updatedAt: '2026-12-06T10:00:00Z' },
        { contingentId: 'sma-1', juryCategoryId: 'danton', jurySlot: 1, score: 75, updatedAt: '2026-12-06T10:00:00Z' },
        { contingentId: 'sma-2', juryCategoryId: 'pbb', jurySlot: 1, score: 80, updatedAt: '2026-12-06T10:00:00Z' },
        { contingentId: 'sma-2', juryCategoryId: 'danton', jurySlot: 1, score: 80, updatedAt: '2026-12-06T10:00:00Z' },
        { contingentId: 'smp-1', juryCategoryId: 'pbb', jurySlot: 1, score: 99, updatedAt: '2026-12-06T10:00:00Z' },
      ],
      penalties: [{ id: 'p1', contingentId: 'sma-2', reason: 'Overtime', points: 5 }],
    });

    expect(result.overallRankings.map((r) => r.contingentId)).toEqual(['sma-1', 'sma-2']);
    expect(result.overallRankings[0].finalScore).toBe(160);
    expect(result.overallRankings[1].finalScore).toBe(155);
    expect(result.overallRankings[0].completedSlots).toBe(1);
  });

  it('breaks equal finalScore by category sortOrder without marking exact tie', () => {
    const result = computeDivisionRankings({
      division: 'SMP',
      juryCount: 2,
      categories: [
        { id: 'danton', name: 'Danton', minScore: 0, maxScore: 100, sortOrder: 2 },
        { id: 'pbb', name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
      ],
      contingents: [
        { id: 'smp-1', division: 'SMP', displayNumber: 1, schoolName: 'SMPN 1' },
        { id: 'smp-2', division: 'SMP', displayNumber: 2, schoolName: 'SMPN 2' },
      ],
      scores: [
        { contingentId: 'smp-1', juryCategoryId: 'pbb', jurySlot: 1, score: 80 },
        { contingentId: 'smp-1', juryCategoryId: 'danton', jurySlot: 1, score: 90 },
        { contingentId: 'smp-2', juryCategoryId: 'pbb', jurySlot: 1, score: 88 },
        { contingentId: 'smp-2', juryCategoryId: 'danton', jurySlot: 1, score: 82 },
      ],
      penalties: [],
    });

    expect(result.overallRankings.map((r) => r.contingentId)).toEqual(['smp-2', 'smp-1']);
    expect(result.overallRankings[0].finalScore).toBe(170);
    expect(result.overallRankings[1].finalScore).toBe(170);
    expect(result.overallRankings[0].isExactTie).toBe(false);
    expect(result.overallRankings[1].isExactTie).toBe(false);
    expect(result.overallRankings.map((r) => r.rank)).toEqual([1, 2]);
  });

  it('marks isExactTie and shares rank when finalScore and all category totals match', () => {
    const result = computeDivisionRankings({
      division: 'SMA',
      juryCount: 2,
      categories: [
        { id: 'pbb', name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
        { id: 'danton', name: 'Danton', minScore: 0, maxScore: 100, sortOrder: 2 },
      ],
      contingents: [
        { id: 'sma-1', division: 'SMA', displayNumber: 1, schoolName: 'SMAN 1' },
        { id: 'sma-2', division: 'SMA', displayNumber: 2, schoolName: 'SMAN 2' },
        { id: 'sma-3', division: 'SMA', displayNumber: 3, schoolName: 'SMAN 3' },
      ],
      scores: [
        { contingentId: 'sma-1', juryCategoryId: 'pbb', jurySlot: 1, score: 85 },
        { contingentId: 'sma-1', juryCategoryId: 'danton', jurySlot: 1, score: 75 },
        { contingentId: 'sma-2', juryCategoryId: 'pbb', jurySlot: 1, score: 85 },
        { contingentId: 'sma-2', juryCategoryId: 'danton', jurySlot: 1, score: 75 },
        { contingentId: 'sma-3', juryCategoryId: 'pbb', jurySlot: 1, score: 70 },
        { contingentId: 'sma-3', juryCategoryId: 'danton', jurySlot: 1, score: 70 },
      ],
      penalties: [],
    });

    expect(result.overallRankings.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(result.overallRankings[0].isExactTie).toBe(true);
    expect(result.overallRankings[1].isExactTie).toBe(true);
    expect(result.overallRankings[2].isExactTie).toBe(false);
  });

  it('counts completedSlots only when every active category is filled in a slot', () => {
    const result = computeDivisionRankings({
      division: 'SMP',
      juryCount: 3,
      categories: [
        { id: 'pbb', name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
        { id: 'varfor', name: 'Variasi & Formasi', minScore: 0, maxScore: 100, sortOrder: 2 },
      ],
      contingents: [
        { id: 'smp-1', division: 'SMP', displayNumber: 1, schoolName: 'SMPN 1' },
      ],
      scores: [
        // Slot 1 complete
        { contingentId: 'smp-1', juryCategoryId: 'pbb', jurySlot: 1, score: 80 },
        { contingentId: 'smp-1', juryCategoryId: 'varfor', jurySlot: 1, score: 85 },
        // Slot 2 partial (missing varfor)
        { contingentId: 'smp-1', juryCategoryId: 'pbb', jurySlot: 2, score: 90 },
        // Slot 3 complete
        { contingentId: 'smp-1', juryCategoryId: 'pbb', jurySlot: 3, score: 82 },
        { contingentId: 'smp-1', juryCategoryId: 'varfor', jurySlot: 3, score: 88 },
      ],
      penalties: [],
    });

    expect(result.overallRankings[0].completedSlots).toBe(2);
    expect(result.overallRankings[0].categoryTotals).toEqual({
      pbb: 252,
      varfor: 173,
    });
    expect(result.overallRankings[0].grossScore).toBe(425);
  });

  it('computes categoryRankings ordered by sortOrder and handles tied category scores', () => {
    const result = computeDivisionRankings({
      division: 'SMA',
      juryCount: 2,
      categories: [
        { id: 'danton', name: 'Danton', minScore: 0, maxScore: 100, sortOrder: 2 },
        { id: 'pbb', name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
      ],
      contingents: [
        { id: 'sma-1', division: 'SMA', displayNumber: 1, schoolName: 'SMAN 1' },
        { id: 'sma-2', division: 'SMA', displayNumber: 2, schoolName: 'SMAN 2' },
      ],
      scores: [
        { contingentId: 'sma-1', juryCategoryId: 'pbb', jurySlot: 1, score: 90 },
        { contingentId: 'sma-1', juryCategoryId: 'danton', jurySlot: 1, score: 80 },
        { contingentId: 'sma-2', juryCategoryId: 'pbb', jurySlot: 1, score: 95 },
        { contingentId: 'sma-2', juryCategoryId: 'danton', jurySlot: 1, score: 80 },
      ],
      penalties: [],
    });

    expect(result.categoryRankings.map((g) => g.categoryId)).toEqual(['pbb', 'danton']);
    expect(result.categoryRankings[0].rankings.map((r) => r.contingentId)).toEqual(['sma-2', 'sma-1']);
    expect(result.categoryRankings[0].rankings[0].score).toBe(95);
    expect(result.categoryRankings[1].rankings.every((r) => r.isExactTie)).toBe(true);
    expect(result.categoryRankings[1].rankings.map((r) => r.rank)).toEqual([1, 1]);
  });

  it('computes per-slot completeness statuses and maps snake_case domain rows', () => {
    const mapped = mapDomainScoringInputs({
      contingents: [
        {
          id: 'c1',
          event_id: 'e1',
          division: 'SMP',
          display_number: 1,
          school_name: 'SMPN 1',
          team_name: 'Tim A',
          origin_city: 'Bandung',
          photo_url: null,
        },
      ],
      categories: [
        { id: 'cat1', event_id: 'e1', name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
        { id: 'cat2', event_id: 'e1', name: 'Danton', min_score: 0, max_score: 100, sort_order: 2 },
      ],
      scores: [
        {
          id: 's1',
          event_id: 'e1',
          contingent_id: 'c1',
          jury_category_id: 'cat1',
          jury_slot: 1,
          score: 80,
          notes: 'Rapih',
          updated_by: 'u1',
          updated_at: '2026-12-06T10:00:00Z',
        },
        {
          id: 's2',
          event_id: 'e1',
          contingent_id: 'c1',
          jury_category_id: 'cat2',
          jury_slot: 1,
          score: 85,
          notes: 'Rapih',
          updated_by: 'u1',
          updated_at: '2026-12-06T10:01:00Z',
        },
        {
          id: 's3',
          event_id: 'e1',
          contingent_id: 'c1',
          jury_category_id: 'cat1',
          jury_slot: 2,
          score: 90,
          notes: null,
          updated_by: 'u1',
          updated_at: '2026-12-06T10:02:00Z',
        },
      ],
      penalties: [],
    });

    const statuses = computeContingentSlotStatuses({
      contingentId: 'c1',
      categories: mapped.categories,
      scores: mapped.scores,
      juryCount: 3,
    });

    expect(statuses).toHaveLength(3);
    expect(statuses[0]).toMatchObject({
      slot: 1,
      isComplete: true,
      filledCount: 2,
      totalCategories: 2,
      totalScore: 165,
      updatedAt: '2026-12-06T10:01:00Z',
      notes: 'Rapih',
    });
    expect(statuses[1]).toMatchObject({
      slot: 2,
      isComplete: false,
      filledCount: 1,
      totalScore: 90,
    });
    expect(statuses[2]).toMatchObject({
      slot: 3,
      isComplete: false,
      filledCount: 0,
      totalScore: 0,
      updatedAt: null,
    });
  });
});
