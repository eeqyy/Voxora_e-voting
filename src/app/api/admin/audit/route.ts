import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { forbiddenAdminResponse, mapPostgresError } from '@/lib/admin-helpers';
import { uuidSchema } from '@/lib/validation';
import type { AuditLog, EventConfig } from '@/types/domain';

const auditQuerySchema = z.object({
  eventId: uuidSchema.optional(),
  actorType: z.enum(['all', 'admin', 'voter', 'webhook']).optional().default('all'),
  action: z.string().trim().max(100).optional().default(''),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export async function GET(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const parsed = auditQuerySchema.safeParse({
    eventId: searchParams.get('eventId') ?? undefined,
    actorType: searchParams.get('actorType') ?? undefined,
    action: searchParams.get('action') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
    offset: searchParams.get('offset') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid audit query parameters',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { eventId, actorType, action, limit, offset } = parsed.data;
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
      logs: [],
      totalCount: 0,
      filters: {
        eventId: null,
        actorType,
        action,
      },
    });
  }

  const selectedEvent = eventId
    ? events.find((ev) => ev.id === eventId) ?? null
    : events.find((ev) => ev.is_active) ?? events[0];

  if (!selectedEvent) {
    return NextResponse.json(
      { error: 'Event not found', code: 'EVENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  let query = adminSupabase
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .eq('event_id', selectedEvent.id)
    .order('created_at', { ascending: false });

  if (actorType !== 'all') {
    query = query.eq('actor_type', actorType);
  }

  if (action.length > 0) {
    query = query.ilike('action', `%${escapeIlikePattern(action)}%`);
  }

  const { data: logsData, count, error: logsError } = await query.range(
    offset,
    offset + limit - 1
  );

  if (logsError) {
    return mapPostgresError(logsError);
  }

  const logs = (logsData ?? []) as AuditLog[];

  return NextResponse.json({
    events,
    event: selectedEvent,
    logs,
    totalCount: count ?? logs.length,
    filters: {
      eventId: selectedEvent.id,
      actorType,
      action,
    },
  });
}
