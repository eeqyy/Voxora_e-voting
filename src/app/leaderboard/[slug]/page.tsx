import { notFound } from 'next/navigation';
import { StageLeaderboardClient } from '@/components/leaderboard/StageLeaderboardClient';
import { fetchPublicEventLeaderboard } from '@/lib/public-event-data';

export const dynamic = 'force-dynamic';

interface LeaderboardPageProps {
  params: Promise<{ slug: string }>;
}

export default async function StageLeaderboardPage({
  params,
}: LeaderboardPageProps) {
  const { slug } = await params;
  const data = await fetchPublicEventLeaderboard(slug);

  if (!data) {
    notFound();
  }

  return <StageLeaderboardClient initialData={data} />;
}
