import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import {
  forbiddenAdminResponse,
  mapPostgresError,
  parseJsonBody,
} from '@/lib/admin-helpers';
import {
  computeDivisionRankings,
  mapDomainScoringInputs,
} from '@/lib/scoring';
import {
  divisionSchema,
  saveJurySlotSchema,
  uuidSchema,
} from '@/lib/validation';
import type {
  Contingent,
  ContingentPenalty,
  Division,
  EventConfig,
  JuryCategory,
  JuryScore,
} from '@/types/domain';

interface SaveJurySlotRpcResponse {
  ok: boolean;
  code: string;
  message?: string;
  updated_at?: string;
  total_slot_score?: number;
  current_updated_at?: string;
  current_total_score?: number;
}

const RPC_ERROR_STATUS_MAP: Record<string, number> = {
  SCORE_CONFLICT: 409,
  JURY_LOCKED: 423,
  UNAUTHORIZED_ADMIN: 403,
  EVENT_NOT_FOUND: 404,
  CONTINGENT_NOT_FOUND: 404,
  INVALID_JURY_SLOT: 400,
  INVALID_SCORES_PAYLOAD: 400,
  UNKNOWN_JURY_CATEGORY: 400,
  INCOMPLETE_OR_INVALID_SCORES: 400,
  SCORE_OUT_OF_RANGE: 400,
  NO_JURY_CATEGORIES: 400,
};

export async function GET(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const eventIdParam = searchParams.get('eventId');
  const divisionParam = searchParams.get('division');

  if (eventIdParam !== null) {
    const parsedEventId = uuidSchema.safeParse(eventIdParam);
    if (!parsedEventId.success) {
      return NextResponse.json(
        { error: 'Invalid eventId query parameter' },
        { status: 400 }
      );
    }
  }

  let activeDivision: Division = 'SMP';
  if (divisionParam !== null) {
    const parsedDivision = divisionSchema.safeParse(divisionParam);
    if (!parsedDivision.success) {
      return NextResponse.json(
        { error: 'Invalid division query parameter (expected SMP or SMA)' },
        { status: 400 }
      );
    }
    activeDivision = parsedDivision.data;
  }

  const adminSupabase = createAdminSupabase();
  const { data: eventsData, error: eventsError } = await adminSupabase
    .from('events')
    .select('*')
    .order('created_at', { ascending: false });

  if (eventsError) {
    return mapPostgresError(eventsError);
  }

  const events = (eventsData ?? []) as EventConfig[];
  if (events.length === 0) {
    return NextResponse.json({
      events: [],
      event: null,
      division: activeDivision,
      categories: [],
      contingents: [],
      scores: [],
      penalties: [],
      rankings: computeDivisionRankings({
        division: activeDivision,
        contingents: [],
        categories: [],
        scores: [],
        penalties: [],
        juryCount: 4,
      }),
    });
  }

  const selectedEvent = eventIdParam
    ? events.find((e) => e.id === eventIdParam) ?? null
    : events.find((e) => e.is_active) ?? events[0];

  if (!selectedEvent) {
    return NextResponse.json(
      { error: 'Event not found', code: 'EVENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const [catRes, contingentRes, scoreRes, penaltyRes] = await Promise.all([
    adminSupabase
      .from('jury_categories')
      .select('*')
      .eq('event_id', selectedEvent.id)
      .order('sort_order', { ascending: true }),
    adminSupabase
      .from('contingents')
      .select('*')
      .eq('event_id', selectedEvent.id)
      .order('division', { ascending: true })
      .order('display_number', { ascending: true }),
    adminSupabase
      .from('jury_scores')
      .select('*')
      .eq('event_id', selectedEvent.id),
    adminSupabase
      .from('contingent_penalties')
      .select('*')
      .eq('event_id', selectedEvent.id)
      .order('created_at', { ascending: false }),
  ]);

  if (catRes.error) return mapPostgresError(catRes.error);
  if (contingentRes.error) return mapPostgresError(contingentRes.error);
  if (scoreRes.error) return mapPostgresError(scoreRes.error);
  if (penaltyRes.error) return mapPostgresError(penaltyRes.error);

  const categories = (catRes.data ?? []) as JuryCategory[];
  const allContingents = (contingentRes.data ?? []) as Contingent[];
  const allScores = (scoreRes.data ?? []) as JuryScore[];
  const allPenalties = (penaltyRes.data ?? []) as ContingentPenalty[];

  const mapped = mapDomainScoringInputs({
    contingents: allContingents,
    categories,
    scores: allScores,
    penalties: allPenalties,
  });

  const rankings = computeDivisionRankings({
    division: activeDivision,
    juryCount: selectedEvent.jury_count,
    ...mapped,
  });

  const filteredContingents =
    divisionParam !== null
      ? allContingents.filter((c) => c.division === activeDivision)
      : allContingents;
  const filteredContingentIds = new Set(filteredContingents.map((c) => c.id));

  return NextResponse.json({
    events,
    event: selectedEvent,
    division: activeDivision,
    categories,
    contingents: filteredContingents,
    scores:
      divisionParam !== null
        ? allScores.filter((s) => filteredContingentIds.has(s.contingent_id))
        : allScores,
    penalties:
      divisionParam !== null
        ? allPenalties.filter((p) => filteredContingentIds.has(p.contingent_id))
        : allPenalties,
    rankings,
  });
}

export async function POST(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const parsed = await parseJsonBody(request, saveJurySlotSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const adminSupabase = createAdminSupabase();

  const { data, error } = await adminSupabase.rpc('save_jury_slot_scores', {
    p_event_id: input.eventId,
    p_contingent_id: input.contingentId,
    p_jury_slot: input.jurySlot,
    p_scores_json: input.scores,
    p_notes: input.notes ?? null,
    p_admin_id: admin.userId,
    p_expected_updated_at: input.expectedUpdatedAt ?? null,
    p_force_overwrite: input.forceOverwrite ?? false,
  });

  if (error) {
    return mapPostgresError(error);
  }

  const result = data as SaveJurySlotRpcResponse | null;
  if (!result) {
    return NextResponse.json(
      { error: 'Unexpected empty response from save_jury_slot_scores' },
      { status: 500 }
    );
  }

  if (result.ok) {
    return NextResponse.json({
      ok: true,
      code: result.code,
      updatedAt: result.updated_at ?? null,
      totalSlotScore: result.total_slot_score ?? 0,
      updated_at: result.updated_at ?? null,
      total_slot_score: result.total_slot_score ?? 0,
    });
  }

  const status = RPC_ERROR_STATUS_MAP[result.code] ?? 400;

  if (result.code === 'SCORE_CONFLICT') {
    const currentScores: Record<string, number> = {};
    let currentNotes: string | null = null;

    if (typeof adminSupabase.from === 'function') {
      try {
        const { data: slotRows } = await adminSupabase
          .from('jury_scores')
          .select('jury_category_id, score, notes, updated_at')
          .eq('event_id', input.eventId)
          .eq('contingent_id', input.contingentId)
          .eq('jury_slot', input.jurySlot);

        if (Array.isArray(slotRows)) {
          for (const row of slotRows) {
            if (typeof row.jury_category_id === 'string' && typeof row.score === 'number') {
              currentScores[row.jury_category_id] = row.score;
            }
            if (typeof row.notes === 'string' && !currentNotes) {
              currentNotes = row.notes;
            }
          }
        }
      } catch {
        // Fallback cleanly if conflict details query fails
      }
    }

    return NextResponse.json(
      {
        ok: false,
        code: 'SCORE_CONFLICT',
        error:
          result.message ??
          'Slot ini baru saja diisi atau diubah oleh perangkat lain.',
        currentUpdatedAt: result.current_updated_at ?? null,
        currentTotalScore: result.current_total_score ?? 0,
        current_updated_at: result.current_updated_at ?? null,
        current_total_score: result.current_total_score ?? 0,
        currentScores,
        currentNotes,
      },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      code: result.code,
      error: result.message ?? 'Failed to save jury slot scores',
    },
    { status }
  );
}
