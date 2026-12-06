import { NextResponse } from 'next/server';
import { extractClientIp, mapPostgresError, parseJsonBody } from '@/lib/admin-helpers';
import { checkRateLimit } from '@/lib/rate-limit';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';
import { freeVoteSchema } from '@/lib/validation';

interface CastFreeVoteRpcResponse {
  ok: boolean;
  code: string;
  message?: string;
  vote_id?: string;
  created_at?: string;
}

const FREE_VOTE_IP_LIMIT = 30;
const FREE_VOTE_USER_LIMIT = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

const RPC_STATUS_MAP: Record<string, number> = {
  UNAUTHORIZED: 401,
  USER_NOT_FOUND: 404,
  EVENT_NOT_FOUND: 404,
  CATEGORY_NOT_FOUND: 404,
  CONTINGENT_NOT_FOUND: 404,
  ALREADY_VOTED: 409,
  DIVISION_MISMATCH: 400,
  FREE_VOTE_DISABLED: 400,
  VOTING_NOT_STARTED: 400,
  VOTING_ENDED: 400,
};

function rateLimitExceededResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    {
      error: 'Too many voting requests. Please wait before trying again.',
      code: 'RATE_LIMIT_EXCEEDED',
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSeconds),
      },
    }
  );
}

export async function POST(request: Request) {
  const clientIp = extractClientIp(request);
  const ipRateLimit = checkRateLimit(
    `free-vote:ip:${clientIp ?? 'unknown'}`,
    FREE_VOTE_IP_LIMIT,
    RATE_LIMIT_WINDOW_MS
  );
  if (!ipRateLimit.allowed) {
    return rateLimitExceededResponse(ipRateLimit.retryAfterSeconds);
  }

  const serverSupabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await serverSupabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Google login required for free voting', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const userRateLimit = checkRateLimit(
    `free-vote:user:${user.id}`,
    FREE_VOTE_USER_LIMIT,
    RATE_LIMIT_WINDOW_MS
  );
  if (!userRateLimit.allowed) {
    return rateLimitExceededResponse(userRateLimit.retryAfterSeconds);
  }

  const parsed = await parseJsonBody(request, freeVoteSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const adminSupabase = createAdminSupabase();
  const { data: rpcData, error: rpcError } = await adminSupabase.rpc(
    'cast_free_vote',
    {
      p_event_id: parsed.data.eventId,
      p_vote_category_id: parsed.data.voteCategoryId,
      p_contingent_id: parsed.data.contingentId,
      p_user_id: user.id,
      p_ip: clientIp,
      p_fingerprint: parsed.data.deviceFingerprint ?? null,
    }
  );

  if (rpcError) {
    return mapPostgresError(rpcError);
  }

  const result = rpcData as CastFreeVoteRpcResponse | null;
  if (!result) {
    return NextResponse.json(
      { error: 'Unexpected empty response from cast_free_vote' },
      { status: 500 }
    );
  }

  if (!result.ok) {
    const status = RPC_STATUS_MAP[result.code] ?? 400;
    return NextResponse.json(
      {
        error: result.message ?? 'Failed to record free vote',
        code: result.code,
      },
      { status }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      code: result.code,
      voteId: result.vote_id ?? null,
      createdAt: result.created_at ?? null,
    },
    { status: 201 }
  );
}
