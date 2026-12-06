export type VotingWindowPhase = 'NOT_STARTED' | 'OPEN' | 'ENDED';

export interface CountdownState {
  phase: VotingWindowPhase;
  formattedRemaining: string;
  remainingMs: number;
}

/**
 * Formats an integer amount in Indonesian Rupiah without decimals.
 */
export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

/**
 * Formats a contingent display number as a zero-padded tag (e.g. #01).
 */
export function formatDisplayNumber(displayNumber: number): string {
  return `#${String(displayNumber).padStart(2, '0')}`;
}

/**
 * Formats a millisecond duration as HH:MM:SS (or Xh HH:MM:SS when >= 24 hours).
 */
export function formatCountdownDuration(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.floor(safeMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (days > 0) {
    return `${days}h ${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}:${ss}`;
}

/**
 * Computes the current voting window phase and formatted remaining time.
 */
export function computeVotingCountdown(
  nowMs: number,
  votingStartAt: string,
  votingEndAt: string
): CountdownState {
  const startMs = Date.parse(votingStartAt);
  const endMs = Date.parse(votingEndAt);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { phase: 'ENDED', formattedRemaining: '00:00:00', remainingMs: 0 };
  }

  if (nowMs < startMs) {
    const diff = startMs - nowMs;
    return {
      phase: 'NOT_STARTED',
      formattedRemaining: formatCountdownDuration(diff),
      remainingMs: diff,
    };
  }

  if (nowMs >= endMs) {
    return {
      phase: 'ENDED',
      formattedRemaining: '00:00:00',
      remainingMs: 0,
    };
  }

  const diff = endMs - nowMs;
  return {
    phase: 'OPEN',
    formattedRemaining: formatCountdownDuration(diff),
    remainingMs: diff,
  };
}
