import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import {
  extractClientIp,
  forbiddenAdminResponse,
  mapPostgresError,
  recordAdminAuditLogs,
} from '@/lib/admin-helpers';
import {
  buildJuryExcelBuffer,
  buildVotingExcelBuffer,
} from '@/lib/export/berita-acara-excel';
import {
  buildJuryPdfBuffer,
  buildVotingPdfBuffer,
} from '@/lib/export/berita-acara-pdf';
import { uuidSchema } from '@/lib/validation';
import type {
  Contingent,
  ContingentPenalty,
  ContingentVoteTotal,
  EventConfig,
  JuryCategory,
  JuryScore,
  Transaction,
  Vote,
  VoteCategory,
} from '@/types/domain';

const exportQuerySchema = z.object({
  eventId: uuidSchema,
  scope: z.enum(['jury', 'voting']),
  format: z.enum(['pdf', 'xlsx']),
});

const EXPORT_PAGE_SIZE = 1000;
const MAX_EXPORT_PAGES = 500;

interface PostgresErrorLike {
  code?: string;
  message?: string;
  details?: string;
}

async function fetchAllByRange<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: PostgresErrorLike | null }>
): Promise<{ data: T[]; error: PostgresErrorLike | null }> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_EXPORT_PAGES; page++) {
    const from = page * EXPORT_PAGE_SIZE;
    const to = from + EXPORT_PAGE_SIZE - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      return { data: [], error };
    }
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < EXPORT_PAGE_SIZE) {
      break;
    }
  }
  return { data: rows, error: null };
}

function sanitizeFilenameSegment(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'event';
}

export async function GET(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const parsed = exportQuerySchema.safeParse({
    eventId: searchParams.get('eventId'),
    scope: searchParams.get('scope'),
    format: searchParams.get('format'),
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid export parameters (expected eventId UUID, scope=jury|voting, format=pdf|xlsx)',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { eventId, scope, format } = parsed.data;
  const adminSupabase = createAdminSupabase();

  const { data: eventData, error: eventError } = await adminSupabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle();

  if (eventError) {
    return mapPostgresError(eventError);
  }
  if (!eventData) {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  }

  const event = eventData as EventConfig;
  const generatedAt = new Date().toISOString();
  const dateStamp = generatedAt.slice(0, 10);
  const safeSlug = sanitizeFilenameSegment(event.slug);
  const scopeSlug = scope === 'jury' ? 'nilai-juri' : 'voting-publik';
  const filename = `berita-acara-${scopeSlug}-${safeSlug}-${dateStamp}.${format}`;

  let fileBuffer: Buffer;

  if (scope === 'jury') {
    const [catRes, contingentRes, scoreRes, penaltyRes] = await Promise.all([
      adminSupabase
        .from('jury_categories')
        .select('*')
        .eq('event_id', event.id)
        .order('sort_order', { ascending: true }),
      adminSupabase
        .from('contingents')
        .select('*')
        .eq('event_id', event.id)
        .order('division', { ascending: true })
        .order('display_number', { ascending: true }),
      fetchAllByRange<JuryScore>((from, to) =>
        adminSupabase
          .from('jury_scores')
          .select('*')
          .eq('event_id', event.id)
          .order('id', { ascending: true })
          .range(from, to)
      ),
      adminSupabase
        .from('contingent_penalties')
        .select('*')
        .eq('event_id', event.id)
        .order('created_at', { ascending: false }),
    ]);

    if (catRes.error) return mapPostgresError(catRes.error);
    if (contingentRes.error) return mapPostgresError(contingentRes.error);
    if (scoreRes.error) return mapPostgresError(scoreRes.error);
    if (penaltyRes.error) return mapPostgresError(penaltyRes.error);

    const juryData = {
      event,
      categories: (catRes.data ?? []) as JuryCategory[],
      contingents: (contingentRes.data ?? []) as Contingent[],
      scores: scoreRes.data,
      penalties: (penaltyRes.data ?? []) as ContingentPenalty[],
      generatedAt,
      generatedBy: admin.displayName,
    };

    fileBuffer =
      format === 'pdf'
        ? buildJuryPdfBuffer(juryData)
        : await buildJuryExcelBuffer(juryData);
  } else {
    const [contingentRes, voteCategoryRes, votesRes, transactionsRes] =
      await Promise.all([
        adminSupabase
          .from('contingents')
          .select('*')
          .eq('event_id', event.id)
          .order('division', { ascending: true })
          .order('display_number', { ascending: true }),
        adminSupabase
          .from('vote_categories')
          .select('*')
          .eq('event_id', event.id)
          .order('sort_order', { ascending: true }),
        fetchAllByRange<Vote>((from, to) =>
          adminSupabase
            .from('votes')
            .select('*')
            .eq('event_id', event.id)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllByRange<Transaction>((from, to) =>
          adminSupabase
            .from('transactions')
            .select('*')
            .eq('event_id', event.id)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to)
        ),
      ]);

    if (contingentRes.error) return mapPostgresError(contingentRes.error);
    if (voteCategoryRes.error) return mapPostgresError(voteCategoryRes.error);
    if (votesRes.error) return mapPostgresError(votesRes.error);
    if (transactionsRes.error) return mapPostgresError(transactionsRes.error);

    const voteCategories = (voteCategoryRes.data ?? []) as VoteCategory[];
    const categoryIds = voteCategories.map((vc) => vc.id);

    let voteTotals: ContingentVoteTotal[] = [];
    if (categoryIds.length > 0) {
      const totalsRes = await adminSupabase
        .from('contingent_vote_totals')
        .select('*')
        .in('vote_category_id', categoryIds);

      if (totalsRes.error) {
        return mapPostgresError(totalsRes.error);
      }
      voteTotals = (totalsRes.data ?? []) as ContingentVoteTotal[];
    }

    const votingData = {
      event,
      contingents: (contingentRes.data ?? []) as Contingent[],
      voteCategories,
      votes: votesRes.data,
      voteTotals,
      transactions: transactionsRes.data,
      generatedAt,
      generatedBy: admin.displayName,
    };

    fileBuffer =
      format === 'pdf'
        ? buildVotingPdfBuffer(votingData)
        : await buildVotingExcelBuffer(votingData);
  }

  await recordAdminAuditLogs(adminSupabase, [
    {
      eventId: event.id,
      actorId: admin.userId,
      action: 'export.generated',
      entityType: 'event',
      entityId: event.id,
      ipAddress: extractClientIp(request),
      metadata: {
        scope,
        format,
        filename,
      },
    },
  ]);

  const contentType =
    format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  return new NextResponse(new Uint8Array(fileBuffer), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}
