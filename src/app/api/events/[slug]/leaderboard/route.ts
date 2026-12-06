import { NextResponse } from 'next/server';
import { mapPostgresError } from '@/lib/admin-helpers';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { divisionSchema, uuidSchema } from '@/lib/validation';
import { maskLeaderboardForFreeze } from '@/lib/voting';
import type {
  Contingent,
  ContingentVoteTotal,
  EventConfig,
  Transaction,
  VoteCategory,
} from '@/types/domain';

type RouteContext = {
  params: Promise<{ slug: string }>;
};

const SLUG_PATTERN = /^[a-z0-9-]{2,100}$/;
const TICKER_LIMIT = 20;

type PublicEventRow = Pick<
  EventConfig,
  | 'id'
  | 'slug'
  | 'name'
  | 'is_active'
  | 'is_frozen'
  | 'voting_start_at'
  | 'voting_end_at'
  | 'vote_price'
  | 'free_vote_enabled'
  | 'paid_vote_enabled'
>;

type TickerTransactionRow = Pick<
  Transaction,
  'voter_name' | 'support_message' | 'vote_quantity' | 'contingent_id'
>;

function formatTickerMessage(
  tx: TickerTransactionRow,
  contingentMap: Map<string, Contingent>
): string {
  const voterLabel = tx.voter_name?.trim() || 'Pendukung';
  const schoolName = contingentMap.get(tx.contingent_id)?.school_name ?? 'Kontingen';
  const base = `${voterLabel} mendukung ${schoolName} (+${tx.vote_quantity} suara)`;
  const message = tx.support_message?.trim();
  return message ? `${base} — "${message}"` : base;
}

export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug)) {
    return NextResponse.json(
      { error: 'Invalid event slug', code: 'INVALID_SLUG' },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const divisionParam = searchParams.get('division');
  const voteCategoryIdParam = searchParams.get('voteCategoryId');

  if (divisionParam !== null) {
    const parsedDivision = divisionSchema.safeParse(divisionParam);
    if (!parsedDivision.success) {
      return NextResponse.json(
        { error: 'Invalid division query parameter (expected SMP or SMA)' },
        { status: 400 }
      );
    }
  }

  if (voteCategoryIdParam !== null) {
    const parsedCatId = uuidSchema.safeParse(voteCategoryIdParam);
    if (!parsedCatId.success) {
      return NextResponse.json(
        { error: 'Invalid voteCategoryId query parameter' },
        { status: 400 }
      );
    }
  }

  const adminSupabase = createAdminSupabase();
  const { data: eventData, error: eventError } = await adminSupabase
    .from('events')
    .select(
      'id, slug, name, is_active, is_frozen, voting_start_at, voting_end_at, vote_price, free_vote_enabled, paid_vote_enabled'
    )
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (eventError) {
    return mapPostgresError(eventError);
  }

  const event = eventData as PublicEventRow | null;
  if (!event) {
    return NextResponse.json(
      { error: 'Active event not found', code: 'EVENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const [categoriesRes, contingentsRes] = await Promise.all([
    adminSupabase
      .from('vote_categories')
      .select('id, event_id, division, name, sort_order')
      .eq('event_id', event.id)
      .order('division', { ascending: true })
      .order('sort_order', { ascending: true }),
    adminSupabase
      .from('contingents')
      .select('id, event_id, division, display_number, school_name, team_name, origin_city, photo_url')
      .eq('event_id', event.id)
      .order('division', { ascending: true })
      .order('display_number', { ascending: true }),
  ]);

  if (categoriesRes.error) {
    return mapPostgresError(categoriesRes.error);
  }
  if (contingentsRes.error) {
    return mapPostgresError(contingentsRes.error);
  }

  const allCategories = (categoriesRes.data ?? []) as VoteCategory[];
  const allContingents = (contingentsRes.data ?? []) as Contingent[];

  const filteredCategories = allCategories.filter((cat) => {
    if (divisionParam && cat.division !== divisionParam) return false;
    if (voteCategoryIdParam && cat.id !== voteCategoryIdParam) return false;
    return true;
  });

  const filteredCategoryIds = filteredCategories.map((cat) => cat.id);

  let totalsList: ContingentVoteTotal[] = [];
  if (filteredCategoryIds.length > 0 && !event.is_frozen) {
    const totalsRes = await adminSupabase
      .from('contingent_vote_totals')
      .select('contingent_id, vote_category_id, total_votes, updated_at')
      .in('vote_category_id', filteredCategoryIds);

    if (totalsRes.error) {
      return mapPostgresError(totalsRes.error);
    }
    totalsList = (totalsRes.data ?? []) as ContingentVoteTotal[];
  }

  let rawTickerMessages: string[] = [];
  if (!event.is_frozen) {
    const tickerRes = await adminSupabase
      .from('transactions')
      .select('voter_name, support_message, vote_quantity, contingent_id')
      .eq('event_id', event.id)
      .eq('status', 'PAID')
      .order('paid_at', { ascending: false })
      .limit(TICKER_LIMIT);

    if (tickerRes.error) {
      return mapPostgresError(tickerRes.error);
    }

    const contingentMap = new Map(allContingents.map((c) => [c.id, c]));
    rawTickerMessages = ((tickerRes.data ?? []) as TickerTransactionRow[]).map((tx) =>
      formatTickerMessage(tx, contingentMap)
    );
  }

  const totalsMap = new Map(
    totalsList.map((t) => [`${t.vote_category_id}:${t.contingent_id}`, t.total_votes])
  );

  let finalTickerMessages: string[] = [];
  const leaderboards = filteredCategories.map((category) => {
    const divisionContingents = allContingents.filter(
      (c) => c.division === category.division
    );

    const unmaskedRows = divisionContingents.map((c) => ({
      contingentId: c.id,
      displayNumber: c.display_number,
      schoolName: c.school_name,
      teamName: c.team_name,
      originCity: c.origin_city,
      photoUrl: c.photo_url,
      division: c.division,
      totalVotes: totalsMap.get(`${category.id}:${c.id}`) ?? 0,
    }));

    const masked = maskLeaderboardForFreeze(
      event.is_frozen,
      unmaskedRows,
      rawTickerMessages
    );
    finalTickerMessages = masked.tickerMessages;

    return {
      voteCategoryId: category.id,
      voteCategoryName: category.name,
      division: category.division,
      rows: masked.rows,
    };
  });

  if (filteredCategories.length === 0) {
    const maskedEmpty = maskLeaderboardForFreeze(
      event.is_frozen,
      [],
      rawTickerMessages
    );
    finalTickerMessages = maskedEmpty.tickerMessages;
  }

  return NextResponse.json({
    event: {
      id: event.id,
      slug: event.slug,
      name: event.name,
      isActive: event.is_active,
      isFrozen: event.is_frozen,
      votingStartAt: event.voting_start_at,
      votingEndAt: event.voting_end_at,
      votePrice: event.vote_price,
      freeVoteEnabled: event.free_vote_enabled,
      paidVoteEnabled: event.paid_vote_enabled,
    },
    voteCategories: allCategories.map((cat) => ({
      id: cat.id,
      eventId: cat.event_id,
      division: cat.division,
      name: cat.name,
      sortOrder: cat.sort_order,
    })),
    contingents: allContingents.map((c) => ({
      id: c.id,
      eventId: c.event_id,
      division: c.division,
      displayNumber: c.display_number,
      schoolName: c.school_name,
      teamName: c.team_name,
      originCity: c.origin_city,
      photoUrl: c.photo_url,
    })),
    leaderboards,
    tickerMessages: finalTickerMessages,
  });
}
