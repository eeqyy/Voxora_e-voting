import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import {
  buildJurySlotLabels,
  extractClientIp,
  forbiddenAdminResponse,
  mapPostgresError,
  parseJsonBody,
  recordAdminAuditLogs,
} from '@/lib/admin-helpers';
import {
  createEventSchema,
  DEFAULT_JURY_CATEGORIES,
} from '@/lib/validation';

export async function GET() {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const adminSupabase = createAdminSupabase();
  const { data, error } = await adminSupabase
    .from('events')
    .select('*, jury_categories(*), vote_categories(*)')
    .order('created_at', { ascending: false });

  if (error) {
    return mapPostgresError(error);
  }

  return NextResponse.json({ events: data ?? [] });
}

export async function POST(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const parsed = await parseJsonBody(request, createEventSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const adminSupabase = createAdminSupabase();
  const jurySlotLabels =
    input.jurySlotLabels ?? buildJurySlotLabels(input.juryCount);

  const { data: createdEvent, error: eventError } = await adminSupabase
    .from('events')
    .insert({
      slug: input.slug,
      name: input.name,
      is_active: input.isActive,
      voting_start_at: input.votingStartAt,
      voting_end_at: input.votingEndAt,
      is_frozen: input.isFrozen,
      vote_price: input.votePrice,
      free_vote_enabled: input.freeVoteEnabled,
      paid_vote_enabled: input.paidVoteEnabled,
      jury_count: input.juryCount,
      jury_slot_labels: jurySlotLabels,
      is_jury_locked: input.isJuryLocked,
    })
    .select('*')
    .single();

  if (eventError || !createdEvent) {
    return mapPostgresError(
      eventError ?? { message: 'Failed to create event' },
      'Event slug already exists'
    );
  }

  const juryRows =
    input.juryCategories && input.juryCategories.length > 0
      ? input.juryCategories.map((category, index) => ({
          event_id: createdEvent.id,
          name: category.name,
          min_score: category.minScore,
          max_score: category.maxScore,
          sort_order: category.sortOrder ?? index + 1,
        }))
      : DEFAULT_JURY_CATEGORIES.map((category) => ({
          event_id: createdEvent.id,
          name: category.name,
          min_score: category.min_score,
          max_score: category.max_score,
          sort_order: category.sort_order,
        }));

  const { data: createdJuryCategories, error: juryError } = await adminSupabase
    .from('jury_categories')
    .insert(juryRows)
    .select('*');

  if (juryError) {
    await adminSupabase.from('events').delete().eq('id', createdEvent.id);
    return mapPostgresError(juryError, 'Duplicate jury category name in event');
  }

  let createdVoteCategories: unknown[] = [];
  if (input.voteCategories && input.voteCategories.length > 0) {
    const voteRows = input.voteCategories.map((category, index) => ({
      event_id: createdEvent.id,
      division: category.division,
      name: category.name,
      sort_order: category.sortOrder ?? index + 1,
    }));

    const { data: insertedVoteCategories, error: voteError } = await adminSupabase
      .from('vote_categories')
      .insert(voteRows)
      .select('*');

    if (voteError) {
      await adminSupabase.from('events').delete().eq('id', createdEvent.id);
      return mapPostgresError(
        voteError,
        'Duplicate vote category name in event division'
      );
    }

    createdVoteCategories = insertedVoteCategories ?? [];
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: createdEvent.id,
      actorId: admin.userId,
      action: 'event.created',
      entityType: 'event',
      entityId: createdEvent.id,
      ipAddress: extractClientIp(request),
      metadata: {
        slug: createdEvent.slug,
        name: createdEvent.name,
        jury_count: createdEvent.jury_count,
        vote_price: createdEvent.vote_price,
      },
    },
  ]);

  return NextResponse.json(
    {
      event: createdEvent,
      juryCategories: createdJuryCategories ?? [],
      voteCategories: createdVoteCategories,
    },
    { status: 201 }
  );
}
