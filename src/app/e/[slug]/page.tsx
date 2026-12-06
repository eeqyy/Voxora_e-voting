import { notFound } from 'next/navigation';
import { PublicVotingClient } from '@/components/voting/PublicVotingClient';
import {
  fetchPublicEventLeaderboard,
  fetchUserFreeVotedCategoryIds,
  type VoterUserInfo,
} from '@/lib/public-event-data';
import { createServerSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface EventVotingPageProps {
  params: Promise<{ slug: string }>;
}

async function resolveOptionalVoterSession(): Promise<VoterUserInfo | null> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }

  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const fullName =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      null;

    return {
      id: user.id,
      email: user.email ?? null,
      fullName,
    };
  } catch {
    return null;
  }
}

export default async function EventVotingPage({ params }: EventVotingPageProps) {
  const { slug } = await params;
  const data = await fetchPublicEventLeaderboard(slug);

  if (!data) {
    notFound();
  }

  const user = await resolveOptionalVoterSession();
  const freeVotedCategoryIds = user
    ? await fetchUserFreeVotedCategoryIds(data.event.id, user.id)
    : [];

  return (
    <PublicVotingClient
      initialData={data}
      initialUser={user}
      initialFreeVotedCategoryIds={freeVotedCategoryIds}
    />
  );
}
