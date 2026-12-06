import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { JuryScoringWorkspace } from '@/components/admin/scoring/JuryScoringWorkspace';
import type { Division } from '@/types/domain';

export const dynamic = 'force-dynamic';

interface AdminScoringPageProps {
  searchParams: Promise<{
    eventId?: string;
    division?: string;
    tab?: string;
  }>;
}

function normalizeDivision(value?: string): Division {
  return value === 'SMA' ? 'SMA' : 'SMP';
}

function normalizeTab(value?: string): 'input' | 'rankings' {
  return value === 'rankings' ? 'rankings' : 'input';
}

function ScoringWorkspaceSkeleton() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <div className="border-b-[3px] border-ink bg-paper-2 px-4 py-4">
        <div className="mx-auto max-w-4xl space-y-3">
          <div className="h-7 w-56 motion-safe:animate-pulse bg-paper-3" />
          <div className="h-11 w-full motion-safe:animate-pulse bg-paper-3" />
        </div>
      </div>
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <div className="grid grid-cols-2 gap-3">
          <div className="h-12 motion-safe:animate-pulse border-2 border-rule bg-plate" />
          <div className="h-12 motion-safe:animate-pulse border-2 border-rule bg-plate" />
        </div>
        <div className="h-72 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
      </div>
    </div>
  );
}

export default async function AdminScoringPage({ searchParams }: AdminScoringPageProps) {
  const admin = await requireAdminUser();
  if (!admin) {
    redirect('/admin/login?error=unauthorized');
  }

  const params = await searchParams;
  const initialEventId =
    typeof params.eventId === 'string' && params.eventId.length > 0
      ? params.eventId
      : null;
  const initialDivision = normalizeDivision(params.division);
  const initialTab = normalizeTab(params.tab);

  return (
    <Suspense fallback={<ScoringWorkspaceSkeleton />}>
      <JuryScoringWorkspace
        adminDisplayName={admin.displayName}
        initialEventId={initialEventId}
        initialDivision={initialDivision}
        initialTab={initialTab}
      />
    </Suspense>
  );
}
