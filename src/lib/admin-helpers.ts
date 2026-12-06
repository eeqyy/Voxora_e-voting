import { NextResponse } from 'next/server';
import type { ZodType, ZodTypeDef } from 'zod';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { uuidSchema } from '@/lib/validation';

type AdminSupabaseClient = ReturnType<typeof createAdminSupabase>;

export interface AdminAuditEntry {
  eventId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

interface PostgresErrorLike {
  code?: string;
  message?: string;
  details?: string;
}

/**
 * Standard 403 response when an endpoint is invoked without verified admin privileges.
 */
export function forbiddenAdminResponse() {
  return NextResponse.json(
    { error: 'Forbidden: admin access required' },
    { status: 403 }
  );
}

/**
 * Validates a route UUID parameter and returns a 400 response if invalid.
 */
export function validateUuidParam(
  value: string,
  label = 'id'
): { ok: true; id: string } | { ok: false; response: NextResponse } {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Invalid ${label}: expected UUID` },
        { status: 400 }
      ),
    };
  }
  return { ok: true, id: parsed.data };
}

/**
 * Parses JSON request body and validates it against a Zod schema.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: ZodType<T, ZodTypeDef, unknown>
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: 'Validation failed',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Extracts client IP address from forwarded headers for audit logging.
 */
export function extractClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first && /^[0-9a-fA-F:.]{3,45}$/.test(first)) {
      return first;
    }
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp && /^[0-9a-fA-F:.]{3,45}$/.test(realIp)) {
    return realIp;
  }

  return null;
}

/**
 * Maps PostgreSQL / PostgREST errors to HTTP status codes (notably 23505 -> 409).
 */
export function mapPostgresError(
  error: PostgresErrorLike,
  conflictMessage = 'Resource already exists'
): NextResponse {
  if (error.code === '23505') {
    return NextResponse.json(
      { error: conflictMessage, code: 'CONFLICT' },
      { status: 409 }
    );
  }
  if (error.code === '23503') {
    return NextResponse.json(
      { error: 'Referenced resource does not exist', code: 'FOREIGN_KEY_VIOLATION' },
      { status: 404 }
    );
  }
  if (error.code === '23514' || error.code === '22P02') {
    return NextResponse.json(
      { error: error.message || 'Database constraint violation', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { error: error.message || 'Internal database error' },
    { status: 500 }
  );
}

/**
 * Generates default or resized jury slot labels for a given jury_count (1..10).
 */
export function buildJurySlotLabels(
  count: number,
  existingLabels?: readonly string[]
): string[] {
  return Array.from({ length: count }, (_, index) => {
    const existing = existingLabels?.[index]?.trim();
    return existing && existing.length > 0 ? existing : `Juri ${index + 1}`;
  });
}

/**
 * Inserts one or more admin audit log rows using the service-role client.
 */
export async function recordAdminAuditLogs(
  adminSupabase: AdminSupabaseClient,
  entries: AdminAuditEntry[]
): Promise<void> {
  if (entries.length === 0) {
    return;
  }

  const rows = entries.map((entry) => ({
    event_id: entry.eventId,
    actor_type: 'admin' as const,
    actor_id: entry.actorId,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    metadata: entry.metadata ?? {},
    ip_address: entry.ipAddress ?? null,
  }));

  const payload = rows.length === 1 ? rows[0] : rows;
  const { error } = await adminSupabase.from('audit_logs').insert(payload);

  if (error) {
    console.error('Failed to record admin audit log:', error);
  }
}
