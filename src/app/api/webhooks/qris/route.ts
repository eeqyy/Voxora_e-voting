import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mapPostgresError, parseJsonBody } from '@/lib/admin-helpers';
import { createMidtransQrisAdapter } from '@/lib/payments/midtrans-qris';
import { createAdminSupabase } from '@/lib/supabase/admin';
import type { Transaction, TransactionStatus } from '@/types/domain';

const midtransWebhookSchema = z
  .object({
    order_id: z.string().min(1),
    status_code: z.string().min(1),
    gross_amount: z.union([z.string().min(1), z.number()]),
    signature_key: z.string().min(1),
    transaction_status: z.string().optional(),
    fraud_status: z.string().optional(),
  })
  .passthrough();

interface ConfirmPaidVoteRpcResponse {
  ok: boolean;
  code: string;
  message?: string;
  idempotent?: boolean;
  status?: TransactionStatus;
  transaction_id?: string;
  vote_id?: string | null;
}

function resolveTerminalFailureStatus(
  transactionStatus: string,
  fraudStatus?: string
): 'EXPIRED' | 'FAILED' | null {
  if (transactionStatus === 'expire') {
    return 'EXPIRED';
  }
  if (
    transactionStatus === 'cancel' ||
    transactionStatus === 'deny' ||
    transactionStatus === 'failure'
  ) {
    return 'FAILED';
  }
  if (transactionStatus === 'capture' && fraudStatus && fraudStatus !== 'accept') {
    return 'FAILED';
  }
  return null;
}

export async function POST(request: Request) {
  const parsed = await parseJsonBody(request, midtransWebhookSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const payload = parsed.data;
  const adapter = createMidtransQrisAdapter();

  if (!adapter.verifyWebhookSignature(payload)) {
    return NextResponse.json(
      { error: 'Invalid webhook signature', code: 'INVALID_SIGNATURE' },
      { status: 403 }
    );
  }

  const adminSupabase = createAdminSupabase();
  const { data: txData, error: txError } = await adminSupabase
    .from('transactions')
    .select('id, order_id, amount, status')
    .eq('order_id', payload.order_id)
    .maybeSingle();

  if (txError) {
    return mapPostgresError(txError);
  }

  const tx = txData as Pick<Transaction, 'id' | 'order_id' | 'amount' | 'status'> | null;
  if (!tx) {
    return NextResponse.json(
      { error: 'Transaction not found', code: 'TRANSACTION_NOT_FOUND' },
      { status: 404 }
    );
  }

  const numericGrossAmount = Number(payload.gross_amount);
  if (
    !Number.isFinite(numericGrossAmount) ||
    Math.round(numericGrossAmount) !== tx.amount
  ) {
    return NextResponse.json(
      { error: 'Transaction gross_amount mismatch', code: 'AMOUNT_MISMATCH' },
      { status: 400 }
    );
  }

  const txStatus = (payload.transaction_status ?? '').toLowerCase();
  const fraudStatus = payload.fraud_status?.toLowerCase();

  const isSettled =
    txStatus === 'settlement' ||
    (txStatus === 'capture' && (!fraudStatus || fraudStatus === 'accept'));

  if (isSettled) {
    const { data: rpcData, error: rpcError } = await adminSupabase.rpc(
      'confirm_paid_vote',
      {
        p_order_id: tx.order_id,
      }
    );

    if (rpcError) {
      return mapPostgresError(rpcError);
    }

    const result = rpcData as ConfirmPaidVoteRpcResponse | null;
    if (!result || !result.ok) {
      return NextResponse.json(
        {
          error: result?.message ?? 'Failed to confirm paid vote',
          code: result?.code ?? 'CONFIRM_FAILED',
        },
        { status: result?.code === 'TRANSACTION_NOT_FOUND' ? 404 : 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      code: result.code,
      status: result.status,
      idempotent: Boolean(result.idempotent),
      transactionId: result.transaction_id ?? tx.id,
      voteId: result.vote_id ?? null,
    });
  }

  const failureStatus = resolveTerminalFailureStatus(txStatus, fraudStatus);
  if (failureStatus) {
    if (tx.status !== 'PENDING') {
      return NextResponse.json({
        ok: true,
        code: 'ALREADY_PROCESSED',
        status: tx.status,
        idempotent: true,
        transactionId: tx.id,
      });
    }

    // Only transition PENDING rows so PAID / LATE_PAID states are never overwritten
    const { error: updateError } = await adminSupabase
      .from('transactions')
      .update({ status: failureStatus })
      .eq('id', tx.id)
      .eq('status', 'PENDING');

    if (updateError) {
      return mapPostgresError(updateError);
    }

    return NextResponse.json({
      ok: true,
      code: `TRANSACTION_${failureStatus}`,
      status: failureStatus,
      idempotent: false,
      transactionId: tx.id,
    });
  }

  return NextResponse.json({
    ok: true,
    code: 'IGNORED_STATUS',
    status: tx.status,
    idempotent: true,
    transactionId: tx.id,
  });
}
