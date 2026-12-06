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

interface PreparedCategorySync<TInput extends { id?: string }> {
  existingRows: ExistingCategoryRow[];
  matchedPairs: Array<{ item: TInput; index: number; existing: ExistingCategoryRow }>;
  toInsert: Array<{ item: TInput; index: number }>;
  toDeleteIds: string[];
}

function validateUniqueCategoryInputs<TInput extends { id?: string }>(
  items: readonly TInput[],
  label: string,
  naturalKeyOfInput: (item: TInput) => string
): NextResponse | null {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();

  for (const item of items) {
    if (item.id) {
      if (seenIds.has(item.id)) {
        return NextResponse.json(
          { error: `Duplicate category id in ${label}` },
          { status: 400 }
        );
      }
      seenIds.add(item.id);
    }

    const key = naturalKeyOfInput(item);
    if (seenKeys.has(key)) {
      return NextResponse.json(
        { error: `Duplicate category key (${key}) in ${label}` },
        { status: 400 }
      );
    }
    seenKeys.add(key);
  }

  return null;
}

async function prepareCategorySync<TInput extends { id?: string }>(
  adminSupabase: AdminSupabaseClient,
  table: 'jury_categories' | 'vote_categories',
  eventId: string,
  items: readonly TInput[],
  naturalKeyOfExisting: (row: ExistingCategoryRow) => string,
  naturalKeyOfInput: (item: TInput) => string
): Promise<
  | { ok: true; plan: PreparedCategorySync<TInput> }
  | { ok: false; response: NextResponse }
> {
  const { data: existing, error: fetchError } = await adminSupabase
    .from(table)
    .select('*')
    .eq('event_id', eventId);

  if (fetchError) {
    return { ok: false, response: mapPostgresError(fetchError) };
  }

  const existingRows = (existing ?? []) as ExistingCategoryRow[];
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const existingByKey = new Map(
    existingRows.map((row) => [naturalKeyOfExisting(row), row])
  );

  const matchedPairs: PreparedCategorySync<TInput>['matchedPairs'] = [];
  const toInsert: PreparedCategorySync<TInput>['toInsert'] = [];
  const retainedIds = new Set<string>();

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.id !== undefined) {
      const owned = existingById.get(item.id);
      if (!owned) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: `Category id ${item.id} does not belong to this event` },
            { status: 400 }
          ),
        };
      }
      retainedIds.add(owned.id);
      matchedPairs.push({ item, index, existing: owned });
    } else {
      const byKey = existingByKey.get(naturalKeyOfInput(item));
      if (byKey && !retainedIds.has(byKey.id)) {
        retainedIds.add(byKey.id);
        matchedPairs.push({ item, index, existing: byKey });
      } else {
        toInsert.push({ item, index });
      }
    }
  }

  const toDeleteIds = existingRows
    .filter((row) => !retainedIds.has(row.id))
    .map((row) => row.id);

  return {
    ok: true,
    plan: { existingRows, matchedPairs, toInsert, toDeleteIds },
  };
}

async function applyCategorySync<TInput extends { id?: string }>(
  adminSupabase: AdminSupabaseClient,
  table: 'jury_categories' | 'vote_categories',
  eventId: string,
  plan: PreparedCategorySync<TInput>,
  naturalKeyOfExisting: (row: ExistingCategoryRow) => string,
  naturalKeyOfInput: (item: TInput) => string,
  toDbPayload: (item: TInput, index: number) => Record<string, unknown>
) {
  if (plan.toDeleteIds.length > 0) {
    const { error: deleteError } = await adminSupabase
      .from(table)
      .delete()
      .eq('event_id', eventId)
      .in('id', plan.toDeleteIds);

    if (deleteError) {
      return { error: deleteError };
    }
  }

  // Park any retained row whose current natural key collides with another row's target key
  const targetKeys = new Map<string, string>();
  for (const pair of plan.matchedPairs) {
    targetKeys.set(naturalKeyOfInput(pair.item), pair.existing.id);
  }
  for (const insertItem of plan.toInsert) {
    targetKeys.set(naturalKeyOfInput(insertItem.item), '__new__');
  }

  for (const pair of plan.matchedPairs) {
    const currentKey = naturalKeyOfExisting(pair.existing);
    const nextKey = naturalKeyOfInput(pair.item);
    const keyClaimedBy = targetKeys.get(currentKey);
    if (
      currentKey !== nextKey &&
      keyClaimedBy !== undefined &&
      keyClaimedBy !== pair.existing.id
    ) {
      const tempName = `__tmp_swap_${pair.existing.id}_${crypto.randomUUID().slice(0, 8)}`;
      const { error: tempError } = await adminSupabase
        .from(table)
        .update({ name: tempName })
        .eq('id', pair.existing.id)
        .eq('event_id', eventId);

      if (tempError) {
        return { error: tempError };
      }
    }
  }

  for (const pair of plan.matchedPairs) {
    const payload = toDbPayload(pair.item, pair.index);
    const { error: updateError } = await adminSupabase
      .from(table)
      .update(payload)
      .eq('id', pair.existing.id)
      .eq('event_id', eventId);

    if (updateError) {
      return { error: updateError };
    }
  }

  if (plan.toInsert.length > 0) {
    const insertRows = plan.toInsert.map(({ item, index }) => ({
      event_id: eventId,
      ...toDbPayload(item, index),
    }));
    const { error: insertError } = await adminSupabase
      .from(table)
      .insert(insertRows);

    if (insertError) {
      return { error: insertError };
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

const GENERAL_EVENT_UPDATE_KEYS = new Set([
  'slug',
  'name',
  'isActive',
  'votePrice',
  'freeVoteEnabled',
  'paidVoteEnabled',
  'juryCount',
  'jurySlotLabels',
  'juryCategories',
  'voteCategories',
]);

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

  if (input.juryCategories !== undefined) {
    const duplicateResp = validateUniqueCategoryInputs(
      input.juryCategories,
      'juryCategories',
      (cat) => cat.name
    );
    if (duplicateResp) {
      return duplicateResp;
    }
  }

  if (input.voteCategories !== undefined) {
    const duplicateResp = validateUniqueCategoryInputs(
      input.voteCategories,
      'voteCategories',
      (cat) => `${cat.division}:${cat.name}`
    );
    if (duplicateResp) {
      return duplicateResp;
    }
  }

  const juryPlan =
    input.juryCategories !== undefined
      ? await prepareCategorySync(
          adminSupabase,
          'jury_categories',
          idCheck.id,
          input.juryCategories,
          (row) => String(row.name),
          (cat) => cat.name
        )
      : null;

  if (juryPlan && !juryPlan.ok) {
    return juryPlan.response;
  }

  const votePlan =
    input.voteCategories !== undefined
      ? await prepareCategorySync(
          adminSupabase,
          'vote_categories',
          idCheck.id,
          input.voteCategories,
          (row) => `${String(row.division)}:${String(row.name)}`,
          (cat) => `${cat.division}:${cat.name}`
        )
      : null;

  if (votePlan && !votePlan.ok) {
    return votePlan.response;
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

  if (juryPlan && juryPlan.ok) {
    const { error: syncJuryError } = await applyCategorySync(
      adminSupabase,
      'jury_categories',
      idCheck.id,
      juryPlan.plan,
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

  if (votePlan && votePlan.ok) {
    const { error: syncVoteError } = await applyCategorySync(
      adminSupabase,
      'vote_categories',
      idCheck.id,
      votePlan.plan,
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

  const generalUpdatedFields = Object.entries(input)
    .filter(
      ([key, value]) =>
        value !== undefined && GENERAL_EVENT_UPDATE_KEYS.has(key)
    )
    .map(([key]) => key);

  if (generalUpdatedFields.length > 0 || auditEntries.length === 0) {
    auditEntries.push({
      eventId: idCheck.id,
      actorId: admin.userId,
      action: 'event.updated',
      entityType: 'event',
      entityId: idCheck.id,
      ipAddress,
      metadata: {
        updated_fields:
          generalUpdatedFields.length > 0
            ? generalUpdatedFields
            : Object.keys(input).filter(
                (key) => input[key as keyof UpdateEventInput] !== undefined
              ),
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
