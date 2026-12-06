import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { extractClientIp, mapPostgresError, parseJsonBody } from '@/lib/admin-helpers';
import { createMidtransQrisAdapter } from '@/lib/payments/midtrans-qris';
import { checkRateLimit } from '@/lib/rate-limit';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';
import { createQrisSchema } from '@/lib/validation';
import { evaluateQrisCreationWindow } from '@/lib/voting';
import type { Contingent, EventConfig, Transaction, VoteCategory } from '@/types/domain';

const QRIS_CREATE_IP_LIMIT = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;

async function resolveOptionalVoterUserId(
  adminSupabase: ReturnType<typeof createAdminSupabase>
): Promise<string | null> {
  try {
    const serverSupabase = await createServerSupabase();
    const {
      data: { user },
      error,
    } = await serverSupabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    const email = user.email ?? `${user.id}@unknown.local`;
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const fullName =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      email;

    const { error: upsertError } = await adminSupabase
      .from('users')
      .upsert({ id: user.id, email, full_name: fullName }, { onConflict: 'id' });

    if (upsertError) {
      return null;
    }

    return user.id;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const clientIp = extractClientIp(request);
  const ipRateLimit = checkRateLimit(
    `qris-create:ip:${clientIp ?? 'unknown'}`,
    QRIS_CREATE_IP_LIMIT,
    RATE_LIMIT_WINDOW_MS
  );
  if (!ipRateLimit.allowed) {
    return NextResponse.json(
      {
        error: 'Too many QRIS payment requests. Please wait before trying again.',
        code: 'RATE_LIMIT_EXCEEDED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(ipRateLimit.retryAfterSeconds),
        },
      }
    );
  }

  const parsed = await parseJsonBody(request, createQrisSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const {
    eventId,
    voteCategoryId,
    contingentId,
    voteQuantity,
    voterName,
    supportMessage,
  } = parsed.data;

  const adminSupabase = createAdminSupabase();

  const { data: eventData, error: eventError } = await adminSupabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle();

  if (eventError) {
    return mapPostgresError(eventError);
  }

  const event = eventData as EventConfig | null;
  if (!event || !event.is_active) {
    return NextResponse.json(
      { error: 'Active event not found', code: 'EVENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const windowCheck = evaluateQrisCreationWindow(new Date(), event);
  if (!windowCheck.allowed) {
    return NextResponse.json(
      {
        error: `QRIS payment creation is closed (${windowCheck.reason})`,
        code: windowCheck.reason,
      },
      { status: 400 }
    );
  }

  const [categoryRes, contingentRes] = await Promise.all([
    adminSupabase
      .from('vote_categories')
      .select('*')
      .eq('id', voteCategoryId)
      .eq('event_id', event.id)
      .maybeSingle(),
    adminSupabase
      .from('contingents')
      .select('*')
      .eq('id', contingentId)
      .eq('event_id', event.id)
      .maybeSingle(),
  ]);

  if (categoryRes.error) {
    return mapPostgresError(categoryRes.error);
  }
  if (contingentRes.error) {
    return mapPostgresError(contingentRes.error);
  }

  const voteCategory = categoryRes.data as VoteCategory | null;
  if (!voteCategory) {
    return NextResponse.json(
      { error: 'Vote category not found for this event', code: 'CATEGORY_NOT_FOUND' },
      { status: 404 }
    );
  }

  const contingent = contingentRes.data as Contingent | null;
  if (!contingent) {
    return NextResponse.json(
      { error: 'Contingent not found for this event', code: 'CONTINGENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  if (contingent.division !== voteCategory.division) {
    return NextResponse.json(
      {
        error: 'Contingent division does not match vote category division',
        code: 'DIVISION_MISMATCH',
      },
      { status: 400 }
    );
  }

  // Always calculate gross amount on the server from event.vote_price
  const amount = voteQuantity * event.vote_price;
  const orderId = `QRIS-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const userId = await resolveOptionalVoterUserId(adminSupabase);

  let charge: Awaited<ReturnType<ReturnType<typeof createMidtransQrisAdapter>['createQrisCharge']>>;
  try {
    const adapter = createMidtransQrisAdapter();
    charge = await adapter.createQrisCharge({
      orderId,
      amount,
      expiresAt: windowCheck.expiresAt,
      itemName: `${contingent.school_name} (${voteQuantity} suara)`,
      customerName: voterName ?? null,
    });
  } catch (err) {
    console.error('Midtrans QRIS charge error:', err);
    return NextResponse.json(
      {
        error: 'Failed to initialize QRIS payment charge',
        code: 'PAYMENT_GATEWAY_ERROR',
      },
      { status: 502 }
    );
  }

  const { data: txData, error: txError } = await adminSupabase
    .from('transactions')
    .insert({
      order_id: orderId,
      event_id: event.id,
      vote_category_id: voteCategory.id,
      contingent_id: contingent.id,
      user_id: userId,
      voter_name: voterName ?? null,
      support_message: supportMessage ?? null,
      vote_quantity: voteQuantity,
      amount,
      status: 'PENDING',
      qris_payload: charge.qrisPayload,
      qris_url: charge.qrisUrl,
      expires_at: windowCheck.expiresAt.toISOString(),
    })
    .select(
      'order_id, event_id, vote_category_id, contingent_id, vote_quantity, amount, status, qris_payload, qris_url, paid_at, expires_at'
    )
    .single();

  if (txError) {
    return mapPostgresError(txError);
  }

  const tx = txData as Pick<
    Transaction,
    | 'order_id'
    | 'event_id'
    | 'vote_category_id'
    | 'contingent_id'
    | 'vote_quantity'
    | 'amount'
    | 'status'
    | 'qris_payload'
    | 'qris_url'
    | 'paid_at'
    | 'expires_at'
  >;

  return NextResponse.json(
    {
      orderId: tx.order_id,
      eventId: tx.event_id,
      voteCategoryId: tx.vote_category_id,
      contingentId: tx.contingent_id,
      voteQuantity: tx.vote_quantity,
      amount: tx.amount,
      status: tx.status,
      qrisPayload: tx.qris_payload,
      qrisUrl: tx.qris_url,
      paidAt: tx.paid_at,
      expiresAt: tx.expires_at,
    },
    { status: 201 }
  );
}
