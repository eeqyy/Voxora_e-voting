export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();
const MAX_STORE_ENTRIES_BEFORE_PRUNE = 1000;

function pruneExpiredBuckets(now: number): void {
  if (rateLimitStore.size < MAX_STORE_ENTRIES_BEFORE_PRUNE) {
    return;
  }
  for (const [bucketKey, bucket] of rateLimitStore.entries()) {
    if (now >= bucket.resetAt) {
      rateLimitStore.delete(bucketKey);
    }
  }
}

/**
 * Checks and increments an in-memory fixed-window rate limit counter for `key`.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();

  if (limit <= 0 || windowMs <= 0) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: now + Math.max(windowMs, 1000),
      retryAfterSeconds: Math.max(1, Math.ceil(Math.max(windowMs, 1000) / 1000)),
    };
  }

  pruneExpiredBuckets(now);

  const existing = rateLimitStore.get(key);
  if (!existing || now >= existing.resetAt) {
    const resetAt = now + windowMs;
    rateLimitStore.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: limit - 1,
      resetAt,
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  const nextCount = existing.count + 1;
  existing.count = nextCount;
  return {
    allowed: true,
    remaining: limit - nextCount,
    resetAt: existing.resetAt,
    retryAfterSeconds: 0,
  };
}

/**
 * Clears all in-memory rate-limit counters (primarily for unit tests).
 */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}
