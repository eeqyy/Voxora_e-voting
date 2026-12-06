import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { uuidSchema } from '@/lib/validation';
import {
  AdminDashboardWorkspace,
  type AdminOverviewTab,
  type LatePaidTransactionView,
} from '@/components/admin/AdminDashboardWorkspace';
import type {
  Contingent,
  ContingentVoteTotal,
  Division,
  EventConfig,
  Transaction,
  VoteCategory,
} from '@/types/domain';

export const dynamic = 'force-dynamic';

interface AdminPageProps {
  searchParams: Promise<{
    eventId?: string;
    division?: string;
    tab?: string;
  }>;
}

function normalizeDivision(value?: string): Division {
  return value === 'SMA' ? 'SMA' : 'SMP';
}

function normalizeTab(value?: string): AdminOverviewTab {
  if (value === 'contingents' || value === 'refunds') {
    return value;
  }
  return 'controls';
}

function AdminDashboardSkeleton() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <div className="border-b-[3px] border-ink bg-paper-2 px-4 py-4">
        <div className="mx-auto max-w-6xl space-y-3">
          <div className="h-7 w-60 motion-safe:animate-pulse bg-paper-3" />
          <div className="h-11 w-full motion-safe:animate-pulse bg-paper-3" />
        </div>
      </div>
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
          <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
          <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
          <div className="h-20 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
        </div>
        <div className="h-72 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
      </div>
    </div>
  );
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const admin = await requireAdminUser();
  if (!admin) {
    redirect('/admin/login?error=unauthorized');
  }

  const params = await searchParams;
  const initialDivision = normalizeDivision(params.division);
  const initialTab = normalizeTab(params.tab);
  const requestedEventId =
    typeof params.eventId === 'string' && uuidSchema.safeParse(params.eventId).success
      ? params.eventId
      : null;

  const adminSupabase = createAdminSupabase();
  let events: EventConfig[] = [];
  let selectedEvent: EventConfig | null = null;
  let contingents: Contingent[] = [];
  let latePaidTransactions: LatePaidTransactionView[] = [];
  let totalValidVotes = 0;
  let serverError: string | null = null;

  const { data: eventsData, error: eventsError } = await adminSupabase
    .from('events')
    .select('*')
    .order('created_at', { ascending: false });

  if (eventsError) {
    serverError = eventsError.message || 'Gagal memuat daftar event.';
  } else {
    events = (eventsData ?? []) as EventConfig[];
    selectedEvent = requestedEventId
      ? events.find((ev) => ev.id === requestedEventId) ??
        events.find((ev) => ev.is_active) ??
        events[0] ??
        null
      : events.find((ev) => ev.is_active) ?? events[0] ?? null;

    if (selectedEvent) {
      const [contingentsRes, voteCategoriesRes, latePaidRes] = await Promise.all([
        adminSupabase
          .from('contingents')
          .select('*')
          .eq('event_id', selectedEvent.id)
          .order('division', { ascending: true })
          .order('display_number', { ascending: true }),
        adminSupabase
          .from('vote_categories')
          .select('*')
          .eq('event_id', selectedEvent.id),
        adminSupabase
          .from('transactions')
          .select('*')
          .eq('event_id', selectedEvent.id)
          .eq('status', 'LATE_PAID')
          .order('paid_at', { ascending: false }),
      ]);

      if (contingentsRes.error) {
        serverError = contingentsRes.error.message;
      } else if (voteCategoriesRes.error) {
        serverError = voteCategoriesRes.error.message;
      } else if (latePaidRes.error) {
        serverError = latePaidRes.error.message;
      } else {
        contingents = (contingentsRes.data ?? []) as Contingent[];
        const voteCategories = (voteCategoriesRes.data ?? []) as VoteCategory[];
        const categoryIds = voteCategories.map((vc) => vc.id);

        if (categoryIds.length > 0) {
          const totalsRes = await adminSupabase
            .from('contingent_vote_totals')
            .select('total_votes')
            .in('vote_category_id', categoryIds);

          if (!totalsRes.error && totalsRes.data) {
            totalValidVotes = (totalsRes.data as Pick<ContingentVoteTotal, 'total_votes'>[]).reduce(
              (sum, row) => sum + (row.total_votes ?? 0),
              0
            );
          }
        }

        const contingentMap = new Map(contingents.map((c) => [c.id, c]));
        const categoryMap = new Map(voteCategories.map((vc) => [vc.id, vc]));

        latePaidTransactions = ((latePaidRes.data ?? []) as Transaction[]).map((tx) => {
          const c = contingentMap.get(tx.contingent_id);
          const vc = categoryMap.get(tx.vote_category_id);
          return {
            ...tx,
            division: c?.division ?? '-',
            contingentLabel: c
              ? `#${String(c.display_number).padStart(2, '0')} ${c.school_name}`
              : tx.contingent_id,
            categoryName: vc?.name ?? tx.vote_category_id,
          };
        });
      }
    }
  }

  return (
    <Suspense fallback={<AdminDashboardSkeleton />}>
      <AdminDashboardWorkspace
        adminDisplayName={admin.displayName}
        events={events}
        selectedEvent={selectedEvent}
        contingents={contingents}
        latePaidTransactions={latePaidTransactions}
        totalValidVotes={totalValidVotes}
        serverError={serverError}
        initialDivision={initialDivision}
        initialTab={initialTab}
      />
    </Suspense>
  );
}
