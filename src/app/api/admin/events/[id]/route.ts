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
  validateUuidParam,
  type AdminAuditEntry,
} from '@/lib/admin-helpers';
import { updateEventSchema, type UpdateEventInput } from '@/lib/validation';

type RouteContext = {
  params: Promise<{ id: string }>;
};

type AdminSupabaseClient = ReturnType<typeof createAdminSupabase>;

type ExistingCategoryRow = { id: string } & Record<string, unknown>;

async function syncEventCategories<TInput extends { id?: string }>(
  adminSupabase: AdminSupabaseClient,
  table: 'jury_categories' | 'vote_categories',
  eventId: string,
  items: readonly TInput[],
  naturalKeyOfExisting: (row: ExistingCategoryRow) => string,
  naturalKeyOfInput: (item: TInput) => string,
  toDbPayload: (item: TInput, index: number) => Record<string, unknown>
) {
  const { data: existing, error: fetchError } = await adminSupabase
    .from(table)
    .select('*')
    .eq('event_id', eventId);

  if (fetchError) {
    return { error: fetchError };
  }

  const existingRows = (existing ?? []) as ExistingCategoryRow[];
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const existingByKey = new Map(
    existingRows.map((row) => [naturalKeyOfExisting(row), row])
  );
  const retainedIds = new Set<string>();

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const matched =
      (item.id && existingById.get(item.id)) ||
      existingByKey.get(naturalKeyOfInput(item));
    const payload = toDbPayload(item, index);

    if (matched) {
      retainedIds.add(matched.id);
      const { error: updateError } = await adminSupabase
        .from(table)
        .update(payload)
        .eq('id', matched.id)
        .eq('event_id', eventId);

      if (updateError) {
        return { error: updateError };
      }
    } else {
      const { data: inserted, error: insertError } = await adminSupabase
        .from(table)
        .insert({ event_id: eventId, ...payload })
        .select('id')
        .single();

      if (insertError) {
        return { error: insertError };
      }
      if (inserted?.id) {
        retainedIds.add(inserted.id);
      }
    }
  }

  const toDeleteIds = existingRows
    .filter((row) => !retainedIds.has(row.id))
    .map((row) => row.id);

  if (toDeleteIds.length > 0) {
    const { error: deleteError } = await adminSupabase
      .from(table)
      .delete()
      .eq('event_id', eventId)
      .in('id', toDeleteIds);

    if (deleteError) {
      return { error: deleteError };
    }
  }

  return { error: null };
}

export async function GET(_request: Request, { params }: RouteContext) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { id } = await params;
  const idCheck = validateUuidParam(id, 'eventId');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const adminSupabase = createAdminSupabase();
  const { data: event, error: eventError } = await adminSupabase
    .from('events')
    .select('*')
    .eq('id', idCheck.id)
    .maybeSingle();

  if (eventError) {
    return mapPostgresError(eventError);
  }
  if (!event) {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  }

  const [juryRes, voteRes] = await Promise.all([
    adminSupabase
      .from('jury_categories')
      .select('*')
      .eq('event_id', idCheck.id)
      .order('sort_order', { ascending: true }),
    adminSupabase
      .from('vote_categories')
      .select('*')
      .eq('event_id', idCheck.id)
      .order('sort_order', { ascending: true }),
  ]);

  if (juryRes.error) {
    return mapPostgresError(juryRes.error);
  }
  if (voteRes.error) {
    return mapPostgresError(voteRes.error);
  }

  return NextResponse.json({
    event,
    juryCategories: juryRes.data ?? [],
    voteCategories: voteRes.data ?? [],
  });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { id } = await params;
  const idCheck = validateUuidParam(id, 'eventId');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const parsed = await parseJsonBody(request, updateEventSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const adminSupabase = createAdminSupabase();

  const { data: existingEvent, error: existingError } = await adminSupabase
    .from('events')
    .select('*')
    .eq('id', idCheck.id)
    .maybeSingle();

  if (existingError) {
    return mapPostgresError(existingError);
  }
  if (!existingEvent) {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  }

  const effectiveStart = input.votingStartAt ?? existingEvent.voting_start_at;
  const effectiveEnd = input.votingEndAt ?? existingEvent.voting_end_at;
  if (Date.parse(effectiveEnd) <= Date.parse(effectiveStart)) {
    return NextResponse.json(
      { error: 'votingEndAt must be strictly after votingStartAt' },
      { status: 400 }
    );
  }

  if (
    input.jurySlotLabels !== undefined &&
    input.juryCount === undefined &&
    input.jurySlotLabels.length !== existingEvent.jury_count
  ) {
    return NextResponse.json(
      { error: 'jurySlotLabels length must match current juryCount' },
      { status: 400 }
    );
  }

  const eventPatch: Record<string, unknown> = {};
  if (input.slug !== undefined) eventPatch.slug = input.slug;
  if (input.name !== undefined) eventPatch.name = input.name;
  if (input.isActive !== undefined) eventPatch.is_active = input.isActive;
  if (input.votingStartAt !== undefined) eventPatch.voting_start_at = input.votingStartAt;
  if (input.votingEndAt !== undefined) eventPatch.voting_end_at = input.votingEndAt;
  if (input.isFrozen !== undefined) eventPatch.is_frozen = input.isFrozen;
  if (input.votePrice !== undefined) eventPatch.vote_price = input.votePrice;
  if (input.freeVoteEnabled !== undefined) eventPatch.free_vote_enabled = input.freeVoteEnabled;
  if (input.paidVoteEnabled !== undefined) eventPatch.paid_vote_enabled = input.paidVoteEnabled;
  if (input.juryCount !== undefined) {
    eventPatch.jury_count = input.juryCount;
    if (input.jurySlotLabels === undefined) {
      eventPatch.jury_slot_labels = buildJurySlotLabels(
        input.juryCount,
        Array.isArray(existingEvent.jury_slot_labels)
          ? existingEvent.jury_slot_labels
          : undefined
      );
    }
  }
  if (input.jurySlotLabels !== undefined) {
    eventPatch.jury_slot_labels = input.jurySlotLabels;
  }
  if (input.isJuryLocked !== undefined) eventPatch.is_jury_locked = input.isJuryLocked;

  let updatedEvent = existingEvent;
  if (Object.keys(eventPatch).length > 0) {
    const { data, error: updateError } = await adminSupabase
      .from('events')
      .update(eventPatch)
      .eq('id', idCheck.id)
      .select('*')
      .single();

    if (updateError || !data) {
      return mapPostgresError(
        updateError ?? { message: 'Failed to update event' },
        'Event slug already exists'
      );
    }
    updatedEvent = data;
  }

  if (input.juryCategories !== undefined) {
    const { error: syncJuryError } = await syncEventCategories(
      adminSupabase,
      'jury_categories',
      idCheck.id,
      input.juryCategories,
      (row) => String(row.name),
      (cat) => cat.name,
      (cat, index) => ({
        name: cat.name,
        min_score: cat.minScore,
        max_score: cat.maxScore,
        sort_order: cat.sortOrder ?? index + 1,
      })
    );
    if (syncJuryError) {
      return mapPostgresError(
        syncJuryError,
        'Duplicate jury category name in event'
      );
    }
  }

  if (input.voteCategories !== undefined) {
    const { error: syncVoteError } = await syncEventCategories(
      adminSupabase,
      'vote_categories',
      idCheck.id,
      input.voteCategories,
      (row) => `${String(row.division)}:${String(row.name)}`,
      (cat) => `${cat.division}:${cat.name}`,
      (cat, index) => ({
        division: cat.division,
        name: cat.name,
        sort_order: cat.sortOrder ?? index + 1,
      })
    );
    if (syncVoteError) {
      return mapPostgresError(
        syncVoteError,
        'Duplicate vote category name in event division'
      );
    }
  }

  const [juryRes, voteRes] = await Promise.all([
    adminSupabase
      .from('jury_categories')
      .select('*')
      .eq('event_id', idCheck.id)
      .order('sort_order', { ascending: true }),
    adminSupabase
      .from('vote_categories')
      .select('*')
      .eq('event_id', idCheck.id)
      .order('sort_order', { ascending: true }),
  ]);

  if (juryRes.error) {
    return mapPostgresError(juryRes.error);
  }
  if (voteRes.error) {
    return mapPostgresError(voteRes.error);
  }

  const ipAddress = extractClientIp(request);
  const auditEntries: AdminAuditEntry[] = [];

  if (input.isFrozen !== undefined && input.isFrozen !== existingEvent.is_frozen) {
    auditEntries.push({
      eventId: idCheck.id,
      actorId: admin.userId,
      action: 'event.freeze_toggled',
      entityType: 'event',
      entityId: idCheck.id,
      ipAddress,
      metadata: {
        previous_is_frozen: existingEvent.is_frozen,
        is_frozen: input.isFrozen,
      },
    });
  }

  if (
    input.isJuryLocked !== undefined &&
    input.isJuryLocked !== existingEvent.is_jury_locked
  ) {
    auditEntries.push({
      eventId: idCheck.id,
      actorId: admin.userId,
      action: 'event.jury_lock_toggled',
      entityType: 'event',
      entityId: idCheck.id,
      ipAddress,
      metadata: {
        previous_is_jury_locked: existingEvent.is_jury_locked,
        is_jury_locked: input.isJuryLocked,
      },
    });
  }

  const startChanged =
    input.votingStartAt !== undefined &&
    Date.parse(input.votingStartAt) !== Date.parse(existingEvent.voting_start_at);
  const endChanged =
    input.votingEndAt !== undefined &&
    Date.parse(input.votingEndAt) !== Date.parse(existingEvent.voting_end_at);

  if (startChanged || endChanged) {
    auditEntries.push({
      eventId: idCheck.id,
      actorId: admin.userId,
      action: 'event.schedule_updated',
      entityType: 'event',
      entityId: idCheck.id,
      ipAddress,
      metadata: {
        previous_voting_start_at: existingEvent.voting_start_at,
        previous_voting_end_at: existingEvent.voting_end_at,
        voting_start_at: updatedEvent.voting_start_at,
        voting_end_at: updatedEvent.voting_end_at,
      },
    });
  }

  if (auditEntries.length === 0) {
    auditEntries.push({
      eventId: idCheck.id,
      actorId: admin.userId,
      action: 'event.updated',
      entityType: 'event',
      entityId: idCheck.id,
      ipAddress,
      metadata: {
        updated_fields: Object.keys(input),
      },
    });
  }

  await recordAdminAuditLogs(adminSupabase, auditEntries);

  return NextResponse.json({
    event: updatedEvent,
    juryCategories: juryRes.data ?? [],
    voteCategories: voteRes.data ?? [],
  });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { id } = await params;
  const idCheck = validateUuidParam(id, 'eventId');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const adminSupabase = createAdminSupabase();
  const { data: deleted, error } = await adminSupabase
    .from('events')
    .delete()
    .eq('id', idCheck.id)
    .select('*')
    .maybeSingle();

  if (error) {
    return mapPostgresError(error);
  }
  if (!deleted) {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, event: deleted });
}
