import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import {
  extractClientIp,
  forbiddenAdminResponse,
  mapPostgresError,
  parseJsonBody,
  recordAdminAuditLogs,
} from '@/lib/admin-helpers';
import {
  createContingentSchema,
  divisionSchema,
  uuidSchema,
} from '@/lib/validation';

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

  if (divisionParam !== null) {
    const parsedDivision = divisionSchema.safeParse(divisionParam);
    if (!parsedDivision.success) {
      return NextResponse.json(
        { error: 'Invalid division query parameter (expected SMP or SMA)' },
        { status: 400 }
      );
    }
  }

  const adminSupabase = createAdminSupabase();
  let query = adminSupabase
    .from('contingents')
    .select('*')
    .order('division', { ascending: true })
    .order('display_number', { ascending: true });

  if (eventIdParam) {
    query = query.eq('event_id', eventIdParam);
  }
  if (divisionParam) {
    query = query.eq('division', divisionParam);
  }

  const { data, error } = await query;
  if (error) {
    return mapPostgresError(error);
  }

  return NextResponse.json({ contingents: data ?? [] });
}

export async function POST(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const parsed = await parseJsonBody(request, createContingentSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const adminSupabase = createAdminSupabase();

  const { data: created, error } = await adminSupabase
    .from('contingents')
    .insert({
      event_id: input.eventId,
      division: input.division,
      display_number: input.displayNumber,
      school_name: input.schoolName,
      team_name: input.teamName ?? null,
      origin_city: input.originCity ?? null,
      photo_url: input.photoUrl ?? null,
    })
    .select('*')
    .single();

  if (error || !created) {
    return mapPostgresError(
      error ?? { message: 'Failed to create contingent' },
      'Display number already exists for this division in the event'
    );
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: created.event_id,
      actorId: admin.userId,
      action: 'contingent.created',
      entityType: 'contingent',
      entityId: created.id,
      ipAddress: extractClientIp(request),
      metadata: {
        division: created.division,
        display_number: created.display_number,
        school_name: created.school_name,
        team_name: created.team_name,
      },
    },
  ]);

  return NextResponse.json({ contingent: created }, { status: 201 });
}
