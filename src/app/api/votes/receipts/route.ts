import { NextResponse } from 'next/server';
import { mapPostgresError } from '@/lib/admin-helpers';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';
import { uuidSchema } from '@/lib/validation';
import type { Transaction, Vote } from '@/types/domain';

type SafeVoteReceiptRow = Pick<
  Vote,
  | 'id'
  | 'event_id'
  | 'vote_category_id'
  | 'contingent_id'
  | 'transaction_id'
  | 'source'
  | 'vote_weight'
  | 'created_at'
>;

type SafeTransactionReceiptRow = Pick<
  Transaction,
  | 'order_id'
  | 'event_id'
  | 'vote_category_id'
  | 'contingent_id'
  | 'vote_quantity'
  | 'amount'
  | 'status'
  | 'paid_at'
  | 'expires_at'
  | 'created_at'
>;

export async function GET(request: Request) {
  const serverSupabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await serverSupabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Authentication required to view vote receipts', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const eventIdParam = searchParams.get('eventId');

  if (eventIdParam !== null) {
    const parsedEventId = uuidSchema.safeParse(eventIdParam);
    if (!parsedEventId.success) {
      return NextResponse.json(
        { error: 'Invalid eventId query parameter' },
        { status: 400 }
      );
    }
  }

  const adminSupabase = createAdminSupabase();

  let votesQuery = adminSupabase
    .from('votes')
    .select(
      'id, event_id, vote_category_id, contingent_id, transaction_id, source, vote_weight, created_at'
    )
    .eq('user_id', user.id);

  let transactionsQuery = adminSupabase
    .from('transactions')
    .select(
      'order_id, event_id, vote_category_id, contingent_id, vote_quantity, amount, status, paid_at, expires_at, created_at'
    )
    .eq('user_id', user.id);

  if (eventIdParam) {
    votesQuery = votesQuery.eq('event_id', eventIdParam);
    transactionsQuery = transactionsQuery.eq('event_id', eventIdParam);
  }

  const [votesRes, transactionsRes] = await Promise.all([
    votesQuery.order('created_at', { ascending: false }),
    transactionsQuery.order('created_at', { ascending: false }),
  ]);

  if (votesRes.error) {
    return mapPostgresError(votesRes.error);
  }
  if (transactionsRes.error) {
    return mapPostgresError(transactionsRes.error);
  }

  const votes = ((votesRes.data ?? []) as SafeVoteReceiptRow[]).map((v) => ({
    id: v.id,
    eventId: v.event_id,
    voteCategoryId: v.vote_category_id,
    contingentId: v.contingent_id,
    transactionId: v.transaction_id,
    source: v.source,
    voteWeight: v.vote_weight,
    createdAt: v.created_at,
  }));

  const transactions = ((transactionsRes.data ?? []) as SafeTransactionReceiptRow[]).map(
    (tx) => ({
      orderId: tx.order_id,
      eventId: tx.event_id,
      voteCategoryId: tx.vote_category_id,
      contingentId: tx.contingent_id,
      voteQuantity: tx.vote_quantity,
      amount: tx.amount,
      status: tx.status,
      paidAt: tx.paid_at,
      expiresAt: tx.expires_at,
      createdAt: tx.created_at,
    })
  );

  return NextResponse.json({ votes, transactions });
}
