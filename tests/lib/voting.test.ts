import { describe, it, expect } from 'vitest';
import { evaluateQrisCreationWindow, maskLeaderboardForFreeze } from '@/lib/voting';

describe('evaluateQrisCreationWindow', () => {
  const end = new Date('2026-12-06T17:00:00Z');
  const start = new Date('2026-12-06T08:00:00Z');

  it('rejects QRIS order creation inside the final 2 minutes before voting_end_at', () => {
    const now = new Date('2026-12-06T16:58:05Z');
    const res = evaluateQrisCreationWindow(now, { votingStartAt: start, votingEndAt: end, paidVoteEnabled: true });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('CUTOFF_WINDOW');
  });

  it('rejects QRIS order creation at exactly 2 minutes before voting_end_at', () => {
    const now = new Date('2026-12-06T16:58:00Z');
    const res = evaluateQrisCreationWindow(now, { votingStartAt: start, votingEndAt: end, paidVoteEnabled: true });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('CUTOFF_WINDOW');
  });

  it('clamps expiresAt to voting_end_at when less than 15 minutes remain', () => {
    const now = new Date('2026-12-06T16:50:00Z');
    const res = evaluateQrisCreationWindow(now, { votingStartAt: start, votingEndAt: end, paidVoteEnabled: true });
    expect(res.allowed).toBe(true);
    expect(res.expiresAt.toISOString()).toBe(end.toISOString());
  });

  it('sets expiresAt to 15 minutes from now when more than 15 minutes remain', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const res = evaluateQrisCreationWindow(now, { votingStartAt: start, votingEndAt: end, paidVoteEnabled: true });
    expect(res.allowed).toBe(true);
    expect(res.expiresAt.toISOString()).toBe('2026-12-06T12:15:00.000Z');
  });

  it('rejects when paidVoteEnabled is false', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const res = evaluateQrisCreationWindow(now, { votingStartAt: start, votingEndAt: end, paidVoteEnabled: false });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('PAID_VOTE_DISABLED');
  });

  it('rejects before voting_start_at and after voting_end_at', () => {
    const beforeStart = evaluateQrisCreationWindow(new Date('2026-12-06T07:59:59Z'), {
      votingStartAt: start,
      votingEndAt: end,
      paidVoteEnabled: true,
    });
    expect(beforeStart.allowed).toBe(false);
    expect(beforeStart.reason).toBe('VOTING_NOT_STARTED');

    const afterEnd = evaluateQrisCreationWindow(new Date('2026-12-06T17:00:01Z'), {
      votingStartAt: start,
      votingEndAt: end,
      paidVoteEnabled: true,
    });
    expect(afterEnd.allowed).toBe(false);
    expect(afterEnd.reason).toBe('VOTING_ENDED');
  });

  it('supports EventConfig snake_case fields with ISO strings', () => {
    const now = new Date('2026-12-06T16:50:00Z');
    const res = evaluateQrisCreationWindow(now, {
      voting_start_at: start.toISOString(),
      voting_end_at: end.toISOString(),
      paid_vote_enabled: true,
    });
    expect(res.allowed).toBe(true);
    expect(res.expiresAt.toISOString()).toBe(end.toISOString());
  });
});

describe('maskLeaderboardForFreeze', () => {
  it('hides totalVotes and freezes ticker when isFrozen is true', () => {
    const masked = maskLeaderboardForFreeze(true, [
      { contingentId: 'c1', schoolName: 'SMAN 1', displayNumber: 1, totalVotes: 150, division: 'SMA' },
    ]);
    expect(masked.rows[0].totalVotes).toBeNull();
    expect(masked.tickerMessages).toEqual([]);
  });

  it('sorts rows by displayNumber when frozen so rank order cannot be inferred', () => {
    const masked = maskLeaderboardForFreeze(
      { is_frozen: true },
      [
        { contingentId: 'c3', schoolName: 'SMAN 3', displayNumber: 3, totalVotes: 500, division: 'SMA' },
        { contingentId: 'c1', schoolName: 'SMAN 1', displayNumber: 1, totalVotes: 100, division: 'SMA' },
        { contingentId: 'c2', schoolName: 'SMAN 2', displayNumber: 2, totalVotes: 300, division: 'SMA' },
      ],
      ['SMAN 3 +10 suara']
    );
    expect(masked.rows.map((r) => r.displayNumber)).toEqual([1, 2, 3]);
    expect(masked.rows.every((r) => r.totalVotes === null)).toBe(true);
    expect(masked.tickerMessages).toEqual([]);
  });

  it('preserves totalVotes, sorts by totalVotes desc, and keeps ticker when not frozen', () => {
    const unmasked = maskLeaderboardForFreeze(
      { is_frozen: false },
      [
        { contingentId: 'c1', schoolName: 'SMAN 1', displayNumber: 1, totalVotes: 100, division: 'SMA' },
        { contingentId: 'c3', schoolName: 'SMAN 3', displayNumber: 3, totalVotes: 500, division: 'SMA' },
        { contingentId: 'c2', schoolName: 'SMAN 2', displayNumber: 2, totalVotes: 500, division: 'SMA' },
      ],
      ['SMAN 3 +10 suara']
    );
    expect(unmasked.rows.map((r) => r.contingentId)).toEqual(['c2', 'c3', 'c1']);
    expect(unmasked.rows.map((r) => r.totalVotes)).toEqual([500, 500, 100]);
    expect(unmasked.tickerMessages).toEqual(['SMAN 3 +10 suara']);
  });
});
