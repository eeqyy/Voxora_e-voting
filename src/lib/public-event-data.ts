import { createAdminSupabase } from '@/lib/supabase/admin';
import { maskLeaderboardForFreeze } from '@/lib/voting';
import type {
  Contingent,
  ContingentVoteTotal,
  Division,
  EventConfig,
  Transaction,
  VoteCategory,
} from '@/types/domain';

export interface PublicEventSummary {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  isFrozen: boolean;
  votingStartAt: string;
  votingEndAt: string;
  votePrice: number;
  freeVoteEnabled: boolean;
  paidVoteEnabled: boolean;
}

export interface PublicVoteCategory {
  id: string;
  eventId: string;
  division: Division;
  name: string;
  sortOrder: number;
}

export interface PublicContingent {
  id: string;
  eventId: string;
  division: Division;
  displayNumber: number;
  schoolName: string;
  teamName: string | null;
  originCity: string | null;
  photoUrl: string | null;
}

export interface LeaderboardRow {
  contingentId: string;
  displayNumber: number;
  schoolName: string;
  teamName: string | null;
  originCity: string | null;
  photoUrl: string | null;
  division: Division;
  totalVotes: number | null;
}

export interface CategoryLeaderboard {
  voteCategoryId: string;
  voteCategoryName: string;
  division: Division;
  rows: LeaderboardRow[];
}

export interface PublicLeaderboardPayload {
  event: PublicEventSummary;
  voteCategories: PublicVoteCategory[];
  contingents: PublicContingent[];
  leaderboards: CategoryLeaderboard[];
  tickerMessages: string[];
}

export interface VoterUserInfo {
  id: string;
  email: string | null;
  fullName: string | null;
}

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

const SLUG_PATTERN = /^[a-z0-9-]{2,100}$/;
const TICKER_LIMIT = 20;

function hasSupabaseServerEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

function mapEventSummary(row: PublicEventRow): PublicEventSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    isActive: row.is_active,
    isFrozen: row.is_frozen,
    votingStartAt: row.voting_start_at,
    votingEndAt: row.voting_end_at,
    votePrice: row.vote_price,
    freeVoteEnabled: row.free_vote_enabled,
    paidVoteEnabled: row.paid_vote_enabled,
  };
}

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

/**
 * Fetches active public events for the root landing portal.
 * Returns an empty array if environment variables are unconfigured or query fails.
 */
export async function fetchActivePublicEvents(): Promise<PublicEventSummary[]> {
  if (!hasSupabaseServerEnv()) {
    return [];
  }

  try {
    const adminSupabase = createAdminSupabase();
    const { data, error } = await adminSupabase
      .from('events')
      .select(
        'id, slug, name, is_active, is_frozen, voting_start_at, voting_end_at, vote_price, free_vote_enabled, paid_vote_enabled'
      )
      .eq('is_active', true)
      .order('voting_start_at', { ascending: false });

    if (error || !data) {
      return [];
    }

    return (data as PublicEventRow[]).map(mapEventSummary);
  } catch {
    return [];
  }
}

/**
 * Fetches server-authoritative public event, categories, contingents, and freeze-masked leaderboards.
 */
export async function fetchPublicEventLeaderboard(
  slug: string
): Promise<PublicLeaderboardPayload | null> {
  if (!SLUG_PATTERN.test(slug) || !hasSupabaseServerEnv()) {
    return null;
  }

  try {
    const adminSupabase = createAdminSupabase();
    const { data: eventData, error: eventError } = await adminSupabase
      .from('events')
      .select(
        'id, slug, name, is_active, is_frozen, voting_start_at, voting_end_at, vote_price, free_vote_enabled, paid_vote_enabled'
      )
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();

    if (eventError || !eventData) {
      return null;
    }

    const event = eventData as PublicEventRow;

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

    if (categoriesRes.error || contingentsRes.error) {
      return null;
    }

    const allCategories = (categoriesRes.data ?? []) as VoteCategory[];
    const allContingents = (contingentsRes.data ?? []) as Contingent[];
    const categoryIds = allCategories.map((c) => c.id);

    let totalsList: ContingentVoteTotal[] = [];
    if (categoryIds.length > 0 && !event.is_frozen) {
      const totalsRes = await adminSupabase
        .from('contingent_vote_totals')
        .select('contingent_id, vote_category_id, total_votes, updated_at')
        .in('vote_category_id', categoryIds);

      if (!totalsRes.error && totalsRes.data) {
        totalsList = totalsRes.data as ContingentVoteTotal[];
      }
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

      if (!tickerRes.error && tickerRes.data) {
        const contingentMap = new Map(allContingents.map((c) => [c.id, c]));
        rawTickerMessages = (tickerRes.data as TickerTransactionRow[]).map((tx) =>
          formatTickerMessage(tx, contingentMap)
        );
      }
    }

    const totalsMap = new Map(
      totalsList.map((t) => [`${t.vote_category_id}:${t.contingent_id}`, t.total_votes])
    );

    let finalTickerMessages: string[] = [];
    const leaderboards: CategoryLeaderboard[] = allCategories.map((category) => {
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

    if (allCategories.length === 0) {
      finalTickerMessages = maskLeaderboardForFreeze(
        event.is_frozen,
        [],
        rawTickerMessages
      ).tickerMessages;
    }

    return {
      event: mapEventSummary(event),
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
    };
  } catch {
    return null;
  }
}

/**
 * Fetches vote category IDs where a given authenticated user has already cast a free Google vote.
 */
export async function fetchUserFreeVotedCategoryIds(
  eventId: string,
  userId: string
): Promise<string[]> {
  if (!hasSupabaseServerEnv()) {
    return [];
  }

  try {
    const adminSupabase = createAdminSupabase();
    const { data, error } = await adminSupabase
      .from('votes')
      .select('vote_category_id')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .eq('source', 'free_google');

    if (error || !data) {
      return [];
    }

    return Array.from(
      new Set((data as Array<{ vote_category_id: string }>).map((row) => row.vote_category_id))
    );
  } catch {
    return [];
  }
}
