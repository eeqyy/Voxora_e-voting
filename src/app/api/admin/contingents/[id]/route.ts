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
import { updateContingentSchema } from '@/lib/validation';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { id } = await params;
  const idCheck = validateUuidParam(id, 'contingentId');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const adminSupabase = createAdminSupabase();
  const { data, error } = await adminSupabase
    .from('contingents')
    .select('*')
    .eq('id', idCheck.id)
    .maybeSingle();

  if (error) {
    return mapPostgresError(error);
  }
  if (!data) {
    return NextResponse.json({ error: 'Contingent not found' }, { status: 404 });
  }

  return NextResponse.json({ contingent: data });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { id } = await params;
  const idCheck = validateUuidParam(id, 'contingentId');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const parsed = await parseJsonBody(request, updateContingentSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const patch: Record<string, unknown> = {};
  if (input.division !== undefined) patch.division = input.division;
  if (input.displayNumber !== undefined) patch.display_number = input.displayNumber;
  if (input.schoolName !== undefined) patch.school_name = input.schoolName;
  if (input.teamName !== undefined) patch.team_name = input.teamName;
  if (input.originCity !== undefined) patch.origin_city = input.originCity;
  if (input.photoUrl !== undefined) patch.photo_url = input.photoUrl;

  const adminSupabase = createAdminSupabase();
  const { data: updated, error } = await adminSupabase
    .from('contingents')
    .update(patch)
    .eq('id', idCheck.id)
    .select('*')
    .maybeSingle();

  if (error) {
    return mapPostgresError(
      error,
      'Display number already exists for this division in the event'
    );
  }
  if (!updated) {
    return NextResponse.json({ error: 'Contingent not found' }, { status: 404 });
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: updated.event_id,
      actorId: admin.userId,
      action: 'contingent.updated',
      entityType: 'contingent',
      entityId: updated.id,
      ipAddress: extractClientIp(request),
      metadata: {
        updated_fields: Object.keys(patch),
        division: updated.division,
        display_number: updated.display_number,
      },
    },
  ]);

  return NextResponse.json({ contingent: updated });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { id } = await params;
  const idCheck = validateUuidParam(id, 'contingentId');
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const adminSupabase = createAdminSupabase();
  const { data: deleted, error } = await adminSupabase
    .from('contingents')
    .delete()
    .eq('id', idCheck.id)
    .select('*')
    .maybeSingle();

  if (error) {
    return mapPostgresError(error);
  }
  if (!deleted) {
    return NextResponse.json({ error: 'Contingent not found' }, { status: 404 });
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: deleted.event_id,
      actorId: admin.userId,
      action: 'contingent.deleted',
      entityType: 'contingent',
      entityId: deleted.id,
      ipAddress: extractClientIp(request),
      metadata: {
        division: deleted.division,
        display_number: deleted.display_number,
        school_name: deleted.school_name,
      },
    },
  ]);

  return NextResponse.json({ deleted: true, contingent: deleted });
}
