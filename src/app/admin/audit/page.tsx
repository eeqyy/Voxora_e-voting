import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { uuidSchema } from '@/lib/validation';
import { AdminAuditWorkspace } from '@/components/admin/AdminAuditWorkspace';
import type { AuditActorType } from '@/types/domain';

export const dynamic = 'force-dynamic';

interface AdminAuditPageProps {
  searchParams: Promise<{
    eventId?: string;
    actorType?: string;
    action?: string;
  }>;
}

function normalizeActorType(value?: string): 'all' | AuditActorType {
  if (value === 'admin' || value === 'voter' || value === 'webhook') {
    return value;
  }
  return 'all';
}

function AdminAuditSkeleton() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <div className="border-b-[3px] border-ink bg-paper-2 px-4 py-4">
        <div className="mx-auto max-w-6xl space-y-3">
          <div className="h-7 w-64 motion-safe:animate-pulse bg-paper-3" />
          <div className="h-11 w-full motion-safe:animate-pulse bg-paper-3" />
        </div>
      </div>
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <div className="h-36 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
        <div className="h-72 motion-safe:animate-pulse border-[3px] border-rule bg-plate" />
      </div>
    </div>
  );
}

export default async function AdminAuditPage({ searchParams }: AdminAuditPageProps) {
  const admin = await requireAdminUser();
  if (!admin) {
    redirect('/admin/login?error=unauthorized');
  }

  const params = await searchParams;
  const initialEventId =
    typeof params.eventId === 'string' && uuidSchema.safeParse(params.eventId).success
      ? params.eventId
      : null;
  const initialActorType = normalizeActorType(params.actorType);
  const initialAction =
    typeof params.action === 'string' ? params.action.trim() : '';

  return (
    <Suspense fallback={<AdminAuditSkeleton />}>
      <AdminAuditWorkspace
        adminDisplayName={admin.displayName}
        initialEventId={initialEventId}
        initialActorType={initialActorType}
        initialAction={initialAction}
      />
    </Suspense>
  );
}
