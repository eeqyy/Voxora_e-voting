import { NextResponse } from 'next/server';
import { mapPostgresError } from '@/lib/admin-helpers';
import { createAdminSupabase } from '@/lib/supabase/admin';
import type { Transaction } from '@/types/domain';

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{4,100}$/;

type SafeTransactionStatusRow = Pick<
  Transaction,
  | 'order_id'
  | 'status'
  | 'vote_quantity'
  | 'amount'
  | 'expires_at'
  | 'paid_at'
  | 'qris_url'
  | 'qris_payload'
  | 'contingent_id'
  | 'vote_category_id'
>;

export async function GET(_request: Request, context: RouteContext) {
  const { orderId } = await context.params;

  if (!ORDER_ID_PATTERN.test(orderId)) {
    return NextResponse.json(
      { error: 'Invalid orderId format', code: 'INVALID_ORDER_ID' },
      { status: 400 }
    );
  }

  const adminSupabase = createAdminSupabase();
  const { data, error } = await adminSupabase
    .from('transactions')
    .select(
      'order_id, status, vote_quantity, amount, expires_at, paid_at, qris_url, qris_payload, contingent_id, vote_category_id'
    )
    .eq('order_id', orderId)
    .maybeSingle();

  if (error) {
    return mapPostgresError(error);
  }

  const tx = data as SafeTransactionStatusRow | null;
  if (!tx) {
    return NextResponse.json(
      { error: 'Transaction not found', code: 'TRANSACTION_NOT_FOUND' },
      { status: 404 }
    );
  }

  return NextResponse.json({
    orderId: tx.order_id,
    status: tx.status,
    voteQuantity: tx.vote_quantity,
    amount: tx.amount,
    expiresAt: tx.expires_at,
    paidAt: tx.paid_at,
    qrisUrl: tx.qris_url,
    qrisPayload: tx.qris_payload,
    contingentId: tx.contingent_id,
    voteCategoryId: tx.vote_category_id,
  });
}
