import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import {
  extractClientIp,
  forbiddenAdminResponse,
  mapPostgresError,
  parseJsonBody,
  recordAdminAuditLogs,
  validateUuidParam,
} from '@/lib/admin-helpers';
import { createPenaltySchema, uuidSchema } from '@/lib/validation';

export async function GET(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const eventIdParam = searchParams.get('eventId');
  const contingentIdParam = searchParams.get('contingentId');

  if (eventIdParam !== null) {
    const parsed = uuidSchema.safeParse(eventIdParam);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid eventId query parameter' },
        { status: 400 }
      );
    }
  }

  if (contingentIdParam !== null) {
    const parsed = uuidSchema.safeParse(contingentIdParam);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid contingentId query parameter' },
        { status: 400 }
      );
    }
  }

  const adminSupabase = createAdminSupabase();
  let query = adminSupabase
    .from('contingent_penalties')
    .select('*')
    .order('created_at', { ascending: false });

  if (eventIdParam) {
    query = query.eq('event_id', eventIdParam);
  }
  if (contingentIdParam) {
    query = query.eq('contingent_id', contingentIdParam);
  }

  const { data, error } = await query;
  if (error) {
    return mapPostgresError(error);
  }

  return NextResponse.json({ penalties: data ?? [] });
}

export async function POST(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const parsed = await parseJsonBody(request, createPenaltySchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const adminSupabase = createAdminSupabase();

  const { data: eventRow, error: eventError } = await adminSupabase
    .from('events')
    .select('id, is_jury_locked')
    .eq('id', input.eventId)
    .maybeSingle();

  if (eventError) {
    return mapPostgresError(eventError);
  }
  if (!eventRow) {
    return NextResponse.json(
      { error: 'Event not found', code: 'EVENT_NOT_FOUND' },
      { status: 404 }
    );
  }
  if (eventRow.is_jury_locked) {
    return NextResponse.json(
      {
        error: 'Penilaian juri dan penalti sedang dikunci untuk event ini',
        code: 'JURY_LOCKED',
      },
      { status: 423 }
    );
  }

  const { data: contingentRow, error: contingentError } = await adminSupabase
    .from('contingents')
    .select('id, event_id')
    .eq('id', input.contingentId)
    .eq('event_id', input.eventId)
    .maybeSingle();

  if (contingentError) {
    return mapPostgresError(contingentError);
  }
  if (!contingentRow) {
    return NextResponse.json(
      { error: 'Contingent not found for this event', code: 'CONTINGENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const { data: created, error: insertError } = await adminSupabase
    .from('contingent_penalties')
    .insert({
      event_id: input.eventId,
      contingent_id: input.contingentId,
      reason: input.reason,
      points: input.points,
      created_by: admin.userId,
    })
    .select('*')
    .single();

  if (insertError || !created) {
    return mapPostgresError(insertError ?? { message: 'Failed to create penalty' });
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: created.event_id,
      actorId: admin.userId,
      action: 'penalty.created',
      entityType: 'contingent_penalty',
      entityId: created.id,
      ipAddress: extractClientIp(request),
      metadata: {
        contingent_id: created.contingent_id,
        reason: created.reason,
        points: created.points,
      },
    },
  ]);

  return NextResponse.json({ penalty: created }, { status: 201 });
}

export async function DELETE(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const idCheck = validateUuidParam(searchParams.get('id') ?? '', 'id');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const adminSupabase = createAdminSupabase();

  const { data: existing, error: fetchError } = await adminSupabase
    .from('contingent_penalties')
    .select('*')
    .eq('id', idCheck.id)
    .maybeSingle();

  if (fetchError) {
    return mapPostgresError(fetchError);
  }
  if (!existing) {
    return NextResponse.json(
      { error: 'Penalty not found', code: 'PENALTY_NOT_FOUND' },
      { status: 404 }
    );
  }

  const { data: eventRow, error: eventError } = await adminSupabase
    .from('events')
    .select('id, is_jury_locked')
    .eq('id', existing.event_id)
    .maybeSingle();

  if (eventError) {
    return mapPostgresError(eventError);
  }
  if (eventRow?.is_jury_locked) {
    return NextResponse.json(
      {
        error: 'Penilaian juri dan penalti sedang dikunci untuk event ini',
        code: 'JURY_LOCKED',
      },
      { status: 423 }
    );
  }

  const { data: deleted, error: deleteError } = await adminSupabase
    .from('contingent_penalties')
    .delete()
    .eq('id', idCheck.id)
    .select('*')
    .maybeSingle();

  if (deleteError) {
    return mapPostgresError(deleteError);
  }
  if (!deleted) {
    return NextResponse.json(
      { error: 'Penalty not found', code: 'PENALTY_NOT_FOUND' },
      { status: 404 }
    );
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: deleted.event_id,
      actorId: admin.userId,
      action: 'penalty.deleted',
      entityType: 'contingent_penalty',
      entityId: deleted.id,
      ipAddress: extractClientIp(request),
      metadata: {
        contingent_id: deleted.contingent_id,
        reason: deleted.reason,
        points: deleted.points,
      },
    },
  ]);

  return NextResponse.json({ ok: true, deletedId: deleted.id, penalty: deleted });
}
