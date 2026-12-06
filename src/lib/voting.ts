import type { Division, EventConfig } from '@/types/domain';

export const QRIS_CUTOFF_MS = 2 * 60_000;
export const QRIS_TTL_MS = 15 * 60_000;

export type QrisWindowRejectionReason =
  | 'PAID_VOTE_DISABLED'
  | 'VOTING_NOT_STARTED'
  | 'VOTING_ENDED'
  | 'CUTOFF_WINDOW';

export type QrisWindowEventInput =
  | {
      votingStartAt: Date | string;
      votingEndAt: Date | string;
      paidVoteEnabled: boolean;
    }
  | Pick<EventConfig, 'voting_start_at' | 'voting_end_at' | 'paid_vote_enabled'>;

export interface QrisCreationWindowResult {
  allowed: boolean;
  reason: QrisWindowRejectionReason | null;
  expiresAt: Date;
}

export interface LeaderboardRowInput {
  contingentId: string;
  schoolName: string;
  displayNumber: number;
  totalVotes: number | null;
  division: Division;
}

export type MaskedLeaderboardRow<T extends LeaderboardRowInput> = Omit<T, 'totalVotes'> & {
  totalVotes: number | null;
};

export type FreezeMaskInput = boolean | { isFrozen: boolean } | { is_frozen: boolean };

export interface MaskedLeaderboardResult<T extends LeaderboardRowInput> {
  isFrozen: boolean;
  rows: Array<MaskedLeaderboardRow<T>>;
  tickerMessages: string[];
}

function toTimestampMs(value: Date | string): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new Error('Invalid date value provided to evaluateQrisCreationWindow');
  }
  return ms;
}

function normalizeWindowEvent(event: QrisWindowEventInput): {
  startMs: number;
  endMs: number;
  paidVoteEnabled: boolean;
} {
  if ('votingStartAt' in event) {
    return {
      startMs: toTimestampMs(event.votingStartAt),
      endMs: toTimestampMs(event.votingEndAt),
      paidVoteEnabled: event.paidVoteEnabled,
    };
  }
  return {
    startMs: toTimestampMs(event.voting_start_at),
    endMs: toTimestampMs(event.voting_end_at),
    paidVoteEnabled: event.paid_vote_enabled,
  };
}

function resolveIsFrozen(input: FreezeMaskInput): boolean {
  if (typeof input === 'boolean') {
    return input;
  }
  if ('isFrozen' in input) {
    return input.isFrozen;
  }
  return input.is_frozen;
}

/**
 * Evaluates whether a new QRIS paid-vote order may be created at `now` and computes its clamped `expiresAt`.
 * Rejects orders when paid voting is disabled, outside the voting window, or within 2 minutes of `voting_end_at`.
 */
export function evaluateQrisCreationWindow(
  now: Date | string,
  event: QrisWindowEventInput
): QrisCreationWindowResult {
  const nowMs = toTimestampMs(now);
  const { startMs, endMs, paidVoteEnabled } = normalizeWindowEvent(event);
  const clampedEnd = new Date(endMs);

  if (!paidVoteEnabled) {
    return { allowed: false, reason: 'PAID_VOTE_DISABLED', expiresAt: clampedEnd };
  }
  if (nowMs < startMs) {
    return { allowed: false, reason: 'VOTING_NOT_STARTED', expiresAt: clampedEnd };
  }
  if (nowMs >= endMs) {
    return { allowed: false, reason: 'VOTING_ENDED', expiresAt: clampedEnd };
  }
  if (nowMs >= endMs - QRIS_CUTOFF_MS) {
    return { allowed: false, reason: 'CUTOFF_WINDOW', expiresAt: clampedEnd };
  }

  return {
    allowed: true,
    reason: null,
    expiresAt: new Date(Math.min(nowMs + QRIS_TTL_MS, endMs)),
  };
}

/**
 * Masks vote totals, neutralizes rank ordering (by sorting on `displayNumber`), and clears ticker messages
 * whenever Freeze Mode is active.
 */
export function maskLeaderboardForFreeze<T extends LeaderboardRowInput>(
  eventOrFrozen: FreezeMaskInput,
  rows: readonly T[],
  tickerMessages: readonly string[] = []
): MaskedLeaderboardResult<T> {
  const isFrozen = resolveIsFrozen(eventOrFrozen);

  if (isFrozen) {
    const maskedRows = [...rows]
      .sort((a, b) => a.displayNumber - b.displayNumber)
      .map((row) => ({
        ...row,
        totalVotes: null,
      }));

    return {
      isFrozen: true,
      rows: maskedRows,
      tickerMessages: [],
    };
  }

  const rankedRows = [...rows]
    .sort((a, b) => {
      const voteDiff = (b.totalVotes ?? 0) - (a.totalVotes ?? 0);
      if (voteDiff !== 0) {
        return voteDiff;
      }
      return a.displayNumber - b.displayNumber;
    })
    .map((row) => ({
      ...row,
      totalVotes: row.totalVotes ?? 0,
    }));

  return {
    isFrozen: false,
    rows: rankedRows,
    tickerMessages: [...tickerMessages],
  };
}
