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

  const matchedByIndex = new Map<number, ExistingCategoryRow>();
  const retainedIds = new Set<string>();

  // Pass 1: Claim all explicitly targeted category IDs first
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.id === undefined) {
      continue;
    }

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
    matchedByIndex.set(index, owned);
  }

  // Pass 2: Match id-less items by natural key only against remaining unretained rows
  const toInsert: PreparedCategorySync<TInput>['toInsert'] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.id !== undefined) {
      continue;
    }

    const byKey = existingByKey.get(naturalKeyOfInput(item));
    if (byKey && !retainedIds.has(byKey.id)) {
      retainedIds.add(byKey.id);
      matchedByIndex.set(index, byKey);
    } else {
      toInsert.push({ item, index });
    }
  }

  const matchedPairs: PreparedCategorySync<TInput>['matchedPairs'] = [];
  for (let index = 0; index < items.length; index++) {
    const existingRow = matchedByIndex.get(index);
    if (existingRow) {
      matchedPairs.push({ item: items[index], index, existing: existingRow });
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

function toCategorySyncRpcPayload<TInput extends { id?: string }>(
  plan: PreparedCategorySync<TInput>,
  toDbPayload: (item: TInput, index: number) => Record<string, unknown>
) {
  return {
    delete_ids: plan.toDeleteIds,
    updates: plan.matchedPairs.map(({ item, index, existing }) => ({
      id: existing.id,
      ...toDbPayload(item, index),
    })),
    inserts: plan.toInsert.map(({ item, index }) => toDbPayload(item, index)),
  };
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

  const jurySyncPayload =
    juryPlan && juryPlan.ok
      ? toCategorySyncRpcPayload(juryPlan.plan, (cat, index) => ({
          name: cat.name,
          min_score: cat.minScore,
          max_score: cat.maxScore,
          sort_order: cat.sortOrder ?? index + 1,
        }))
      : null;

  const voteSyncPayload =
    votePlan && votePlan.ok
      ? toCategorySyncRpcPayload(votePlan.plan, (cat, index) => ({
          division: cat.division,
          name: cat.name,
          sort_order: cat.sortOrder ?? index + 1,
        }))
      : null;

  const { data: rpcData, error: rpcError } = await adminSupabase.rpc(
    'admin_update_event_and_categories',
    {
      p_event_id: idCheck.id,
      p_event_patch: eventPatch,
      p_jury_sync: jurySyncPayload,
      p_vote_sync: voteSyncPayload,
    }
  );

  if (rpcError) {
    return mapPostgresError(
      rpcError,
      'Duplicate slug or category name in event'
    );
  }

  const rpcResult = rpcData as {
    ok: boolean;
    code?: string;
    message?: string;
    event?: Record<string, unknown>;
    jury_categories?: unknown[];
    vote_categories?: unknown[];
  } | null;

  if (!rpcResult || !rpcResult.ok || !rpcResult.event) {
    if (rpcResult?.code === 'EVENT_NOT_FOUND') {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }
    return NextResponse.json(
      { error: rpcResult?.message || 'Failed to update event' },
      { status: 500 }
    );
  }

  const updatedEvent = rpcResult.event;
  const juryCategories = rpcResult.jury_categories ?? [];
  const voteCategories = rpcResult.vote_categories ?? [];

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
    juryCategories,
    voteCategories,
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
