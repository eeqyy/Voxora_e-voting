import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockCreateServerSupabase,
  mockCreateAdminSupabase,
  mockCreateMidtransQrisAdapter,
  mockGetServerEnv,
} = vi.hoisted(() => ({
  mockCreateServerSupabase: vi.fn(),
  mockCreateAdminSupabase: vi.fn(),
  mockCreateMidtransQrisAdapter: vi.fn(),
  mockGetServerEnv: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabase: mockCreateServerSupabase,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabase: mockCreateAdminSupabase,
}));

vi.mock('@/lib/payments/midtrans-qris', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payments/midtrans-qris')>(
    '@/lib/payments/midtrans-qris'
  );
  return {
    ...actual,
    createMidtransQrisAdapter: mockCreateMidtransQrisAdapter,
  };
});

vi.mock('@/lib/env', () => ({
  getServerEnv: mockGetServerEnv,
}));

import { resetRateLimitStore } from '@/lib/rate-limit';
import { MidtransQrisAdapter } from '@/lib/payments/midtrans-qris';
import { POST as postFreeVote } from '@/app/api/votes/free/route';
import { POST as postCreateQris } from '@/app/api/votes/qris/create/route';
import { GET as getQrisStatus } from '@/app/api/votes/qris/[orderId]/route';
import { GET as getVoteReceipts } from '@/app/api/votes/receipts/route';
import { POST as postQrisWebhook } from '@/app/api/webhooks/qris/route';
import { GET as getLeaderboard } from '@/app/api/events/[slug]/leaderboard/route';

const EVENT_ID = '10000000-0000-4000-8000-000000000001';
const CAT_SMA_ID = '20000000-0000-4000-8000-000000000001';
const CAT_SMP_ID = '20000000-0000-4000-8000-000000000002';
const CONTINGENT_SMA_ID = '30000000-0000-4000-8000-000000000001';
const CONTINGENT_SMP_ID = '30000000-0000-4000-8000-000000000002';
const USER_ID = '40000000-0000-4000-8000-000000000001';
const SERVER_KEY = 'SB-Mid-server-unit-test-key';

function makeJsonRequest(url: string, method: string, body?: unknown, ip = '203.0.113.50'): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function signMidtrans(orderId: string, statusCode: string, grossAmount: string): string {
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${SERVER_KEY}`)
    .digest('hex');
}

describe('Public Hybrid Voting APIs & Midtrans Webhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();

    mockGetServerEnv.mockReturnValue({
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon-key',
      supabaseServiceRoleKey: 'service-key',
      midtransServerKey: SERVER_KEY,
      midtransClientKey: 'client-key',
      midtransIsProduction: false,
      appUrl: 'http://localhost:3000',
    });

    mockCreateMidtransQrisAdapter.mockImplementation(
      () => new MidtransQrisAdapter({ serverKey: SERVER_KEY, isProduction: false })
    );
  });

  describe('POST /api/votes/free', () => {
    it('rejects unauthenticated requests with 401', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        },
      });

      const res = await postFreeVote(
        makeJsonRequest('http://localhost:3000/api/votes/free', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMA_ID,
          contingentId: CONTINGENT_SMA_ID,
        })
      );

      expect(res.status).toBe(401);
      expect(mockCreateAdminSupabase).not.toHaveBeenCalled();
    });

    it('rejects cross-division votes with 400', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: USER_ID, email: 'voter@gmail.com' } },
            error: null,
          }),
        },
      });

      mockCreateAdminSupabase.mockReturnValue({
        rpc: vi.fn().mockResolvedValue({
          data: {
            ok: false,
            code: 'DIVISION_MISMATCH',
            message: 'Contingent division does not match vote category division',
          },
          error: null,
        }),
      });

      const res = await postFreeVote(
        makeJsonRequest('http://localhost:3000/api/votes/free', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMP_ID,
          contingentId: CONTINGENT_SMA_ID,
        })
      );

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.code).toBe('DIVISION_MISMATCH');
    });

    it('maps duplicate free vote violation (ALREADY_VOTED) to HTTP 409', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: USER_ID, email: 'voter@gmail.com' } },
            error: null,
          }),
        },
      });

      mockCreateAdminSupabase.mockReturnValue({
        rpc: vi.fn().mockResolvedValue({
          data: {
            ok: false,
            code: 'ALREADY_VOTED',
            message: 'You have already used your free vote for this category',
          },
          error: null,
        }),
      });

      const res = await postFreeVote(
        makeJsonRequest('http://localhost:3000/api/votes/free', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMA_ID,
          contingentId: CONTINGENT_SMA_ID,
        })
      );

      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe('ALREADY_VOTED');
    });

    it('accepts a valid free vote even while Freeze Mode is active (201)', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: USER_ID, email: 'voter@gmail.com' } },
            error: null,
          }),
        },
      });

      const mockRpc = vi.fn().mockResolvedValue({
        data: {
          ok: true,
          code: 'VOTE_RECORDED',
          vote_id: '50000000-0000-4000-8000-000000000001',
          created_at: '2026-12-06T12:00:00.000Z',
        },
        error: null,
      });

      mockCreateAdminSupabase.mockReturnValue({ rpc: mockRpc });

      const res = await postFreeVote(
        makeJsonRequest('http://localhost:3000/api/votes/free', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMA_ID,
          contingentId: CONTINGENT_SMA_ID,
          deviceFingerprint: 'fp-abc-123',
        })
      );

      expect(res.status).toBe(201);
      expect(mockRpc).toHaveBeenCalledWith('cast_free_vote', {
        p_event_id: EVENT_ID,
        p_vote_category_id: CAT_SMA_ID,
        p_contingent_id: CONTINGENT_SMA_ID,
        p_user_id: USER_ID,
        p_ip: '203.0.113.50',
        p_fingerprint: 'fp-abc-123',
      });
    });

    it('enforces rate limit and returns 429 with Retry-After', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: USER_ID, email: 'voter@gmail.com' } },
            error: null,
          }),
        },
      });

      mockCreateAdminSupabase.mockReturnValue({
        rpc: vi.fn().mockResolvedValue({
          data: { ok: false, code: 'ALREADY_VOTED', message: 'Already voted' },
          error: null,
        }),
      });

      let lastRes: Response | null = null;
      for (let i = 0; i < 12; i++) {
        lastRes = await postFreeVote(
          makeJsonRequest(
            'http://localhost:3000/api/votes/free',
            'POST',
            {
              eventId: EVENT_ID,
              voteCategoryId: CAT_SMA_ID,
              contingentId: CONTINGENT_SMA_ID,
            },
            `203.0.113.${50 + i}`
          )
        );
        if (lastRes.status === 429) break;
      }

      expect(lastRes?.status).toBe(429);
      expect(Number(lastRes?.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    });
  });

  describe('POST /api/votes/qris/create', () => {
    it('rejects QRIS creation within 2 minutes of voting_end_at with 400', async () => {
      const now = Date.now();
      const eventEndingSoon = {
        id: EVENT_ID,
        slug: 'lkbb-2026',
        name: 'LKBB 2026',
        is_active: true,
        voting_start_at: new Date(now - 3600_000).toISOString(),
        voting_end_at: new Date(now + 60_000).toISOString(), // 1 minute left (< 2m cutoff)
        is_frozen: false,
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
      };

      mockCreateServerSupabase.mockResolvedValue({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: eventEndingSoon, error: null }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table ${table}`);
        }),
      });

      const res = await postCreateQris(
        makeJsonRequest('http://localhost:3000/api/votes/qris/create', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMA_ID,
          contingentId: CONTINGENT_SMA_ID,
          voteQuantity: 5,
        })
      );

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.code).toBe('CUTOFF_WINDOW');
    });

    it('computes amount server-side and clamps expires_at <= voting_end_at', async () => {
      const now = Date.now();
      const votingEndAt = new Date(now + 10 * 60_000).toISOString(); // 10m left (< 15m TTL)
      const activeEvent = {
        id: EVENT_ID,
        slug: 'lkbb-2026',
        name: 'LKBB 2026',
        is_active: true,
        voting_start_at: new Date(now - 3600_000).toISOString(),
        voting_end_at: votingEndAt,
        is_frozen: false,
        vote_price: 2500,
        free_vote_enabled: true,
        paid_vote_enabled: true,
      };

      const mockCreateQrisCharge = vi.fn().mockResolvedValue({
        orderId: 'QRIS-GENERATED',
        qrisPayload: '000201QRSTRING',
        qrisUrl: 'https://api.sandbox.midtrans.com/v2/qris/tx/qr-code',
      });
      mockCreateMidtransQrisAdapter.mockReturnValue({
        createQrisCharge: mockCreateQrisCharge,
        verifyWebhookSignature: vi.fn(),
      });

      mockCreateServerSupabase.mockResolvedValue({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      });

      const insertedRows: Array<Record<string, unknown>> = [];
      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: activeEvent, error: null }),
                }),
              }),
            };
          }
          if (table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: CAT_SMA_ID, event_id: EVENT_ID, division: 'SMA', name: 'Juara Favorit SMA' },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingents') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: CONTINGENT_SMA_ID, event_id: EVENT_ID, division: 'SMA', school_name: 'SMAN 1' },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'transactions') {
            return {
              insert: vi.fn((row: Record<string, unknown>) => {
                insertedRows.push(row);
                return {
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: 'tx-uuid-1',
                        ...row,
                        paid_at: null,
                        created_at: new Date().toISOString(),
                      },
                      error: null,
                    }),
                  }),
                };
              }),
            };
          }
          throw new Error(`Unexpected table ${table}`);
        }),
      });

      const res = await postCreateQris(
        makeJsonRequest('http://localhost:3000/api/votes/qris/create', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMA_ID,
          contingentId: CONTINGENT_SMA_ID,
          voteQuantity: 4,
          amount: 1, // tampered client amount must be ignored
          voterName: 'Alumni 2019',
          supportMessage: 'Semangat!',
        })
      );

      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.amount).toBe(10000); // 4 * 2500
      expect(new Date(body.expiresAt).getTime()).toBeLessThanOrEqual(Date.parse(votingEndAt));
      expect(insertedRows[0]?.amount).toBe(10000);
      expect(new Date(String(insertedRows[0]?.expires_at)).getTime()).toBeLessThanOrEqual(
        Date.parse(votingEndAt)
      );
      expect(mockCreateQrisCharge).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 10000,
        })
      );
    });

    it('rejects cross-division QRIS creation with 400 DIVISION_MISMATCH', async () => {
      const now = Date.now();
      const activeEvent = {
        id: EVENT_ID,
        slug: 'lkbb-2026',
        name: 'LKBB 2026',
        is_active: true,
        voting_start_at: new Date(now - 3600_000).toISOString(),
        voting_end_at: new Date(now + 3600_000).toISOString(),
        is_frozen: false,
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
      };

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: activeEvent, error: null }),
                }),
              }),
            };
          }
          if (table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: CAT_SMP_ID, event_id: EVENT_ID, division: 'SMP', name: 'Juara Favorit SMP' },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingents') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: CONTINGENT_SMA_ID, event_id: EVENT_ID, division: 'SMA', school_name: 'SMAN 1' },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table ${table}`);
        }),
      });

      const res = await postCreateQris(
        makeJsonRequest('http://localhost:3000/api/votes/qris/create', 'POST', {
          eventId: EVENT_ID,
          voteCategoryId: CAT_SMP_ID,
          contingentId: CONTINGENT_SMA_ID,
          voteQuantity: 2,
        })
      );

      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('DIVISION_MISMATCH');
    });
  });

  describe('GET /api/votes/qris/[orderId] & GET /api/votes/receipts', () => {
    it('returns safe QRIS transaction status without PII', async () => {
      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  order_id: 'QRIS-ORDER-001',
                  status: 'PAID',
                  vote_quantity: 5,
                  amount: 10000,
                  expires_at: '2026-12-06T12:15:00.000Z',
                  paid_at: '2026-12-06T12:05:00.000Z',
                  qris_url: 'https://api.sandbox.midtrans.com/qr.png',
                  qris_payload: '000201QR',
                  contingent_id: CONTINGENT_SMA_ID,
                  vote_category_id: CAT_SMA_ID,
                },
                error: null,
              }),
            }),
          }),
        }),
      });

      const res = await getQrisStatus(
        makeJsonRequest('http://localhost:3000/api/votes/qris/QRIS-ORDER-001', 'GET'),
        { params: Promise.resolve({ orderId: 'QRIS-ORDER-001' }) }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({
        orderId: 'QRIS-ORDER-001',
        status: 'PAID',
        voteQuantity: 5,
        amount: 10000,
        expiresAt: '2026-12-06T12:15:00.000Z',
        paidAt: '2026-12-06T12:05:00.000Z',
        qrisUrl: 'https://api.sandbox.midtrans.com/qr.png',
        qrisPayload: '000201QR',
        contingentId: CONTINGENT_SMA_ID,
        voteCategoryId: CAT_SMA_ID,
      });
      expect(body).not.toHaveProperty('email');
      expect(body).not.toHaveProperty('ip_address');
    });

    it('requires authentication on /api/votes/receipts', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      });

      const res = await getVoteReceipts(
        makeJsonRequest('http://localhost:3000/api/votes/receipts', 'GET')
      );
      expect(res.status).toBe(401);
    });

    it('returns authenticated voter receipts without PII fields', async () => {
      mockCreateServerSupabase.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: USER_ID, email: 'voter@gmail.com' } },
            error: null,
          }),
        },
      });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'votes') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'vote-1',
                        event_id: EVENT_ID,
                        vote_category_id: CAT_SMA_ID,
                        contingent_id: CONTINGENT_SMA_ID,
                        transaction_id: null,
                        source: 'free_google',
                        vote_weight: 1,
                        created_at: '2026-12-06T12:00:00Z',
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'transactions') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({
                    data: [
                      {
                        order_id: 'QRIS-ORDER-001',
                        event_id: EVENT_ID,
                        vote_category_id: CAT_SMA_ID,
                        contingent_id: CONTINGENT_SMA_ID,
                        vote_quantity: 5,
                        amount: 10000,
                        status: 'PAID',
                        paid_at: '2026-12-06T12:05:00Z',
                        expires_at: '2026-12-06T12:15:00Z',
                        created_at: '2026-12-06T12:00:00Z',
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table ${table}`);
        }),
      });

      const res = await getVoteReceipts(
        makeJsonRequest('http://localhost:3000/api/votes/receipts', 'GET')
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.votes).toHaveLength(1);
      expect(body.transactions).toHaveLength(1);
      expect(body.votes[0].source).toBe('free_google');
      expect(body.transactions[0].orderId).toBe('QRIS-ORDER-001');
    });
  });

  describe('POST /api/webhooks/qris', () => {
    it('rejects invalid Midtrans signature with 403', async () => {
      const res = await postQrisWebhook(
        makeJsonRequest('http://localhost:3000/api/webhooks/qris', 'POST', {
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '10000.00',
          signature_key: '0'.repeat(128),
          transaction_status: 'settlement',
        })
      );

      expect(res.status).toBe(403);
      expect(mockCreateAdminSupabase).not.toHaveBeenCalled();
    });

    it('rejects webhook when gross_amount does not match stored transaction amount (400)', async () => {
      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'tx-1', order_id: 'QRIS-ORDER-001', amount: 10000, status: 'PENDING' },
                error: null,
              }),
            }),
          }),
        }),
      });

      const res = await postQrisWebhook(
        makeJsonRequest('http://localhost:3000/api/webhooks/qris', 'POST', {
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '2000.00',
          signature_key: signMidtrans('QRIS-ORDER-001', '200', '2000.00'),
          transaction_status: 'settlement',
        })
      );

      expect(res.status).toBe(400);
    });

    it('forwards valid settlement webhook to confirm_paid_vote idempotently (PAID & LATE_PAID)', async () => {
      const mockRpc = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            ok: true,
            code: 'PAID_VOTE_CONFIRMED',
            idempotent: false,
            status: 'PAID',
            transaction_id: 'tx-1',
            vote_id: 'vote-1',
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            ok: true,
            code: 'ALREADY_PROCESSED',
            idempotent: true,
            status: 'LATE_PAID',
            transaction_id: 'tx-2',
            vote_id: null,
          },
          error: null,
        });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'tx-1', order_id: 'QRIS-ORDER-001', amount: 10000, status: 'PENDING' },
                error: null,
              }),
            }),
          }),
        }),
        rpc: mockRpc,
      });

      const sig = signMidtrans('QRIS-ORDER-001', '200', '10000.00');
      const res1 = await postQrisWebhook(
        makeJsonRequest('http://localhost:3000/api/webhooks/qris', 'POST', {
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '10000.00',
          signature_key: sig,
          transaction_status: 'settlement',
        })
      );
      expect(res1.status).toBe(200);
      expect(await res1.json()).toMatchObject({ ok: true, status: 'PAID', idempotent: false });

      const res2 = await postQrisWebhook(
        makeJsonRequest('http://localhost:3000/api/webhooks/qris', 'POST', {
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '10000.00',
          signature_key: sig,
          transaction_status: 'settlement',
        })
      );
      expect(res2.status).toBe(200);
      expect(await res2.json()).toMatchObject({ ok: true, status: 'LATE_PAID', idempotent: true });
      expect(mockRpc).toHaveBeenCalledTimes(2);
      expect(mockRpc).toHaveBeenCalledWith('confirm_paid_vote', { p_order_id: 'QRIS-ORDER-001' });
    });

    it('updates PENDING transaction to EXPIRED/FAILED on expire/cancel without overwriting PAID/LATE_PAID', async () => {
      const mockUpdateEqStatus = vi.fn().mockResolvedValue({ error: null });
      const mockUpdateEqId = vi.fn().mockReturnValue({ eq: mockUpdateEqStatus });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEqId });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi
                .fn()
                .mockResolvedValueOnce({
                  data: { id: 'tx-1', order_id: 'QRIS-EXP-1', amount: 4000, status: 'PENDING' },
                  error: null,
                })
                .mockResolvedValueOnce({
                  data: { id: 'tx-2', order_id: 'QRIS-PAID-1', amount: 4000, status: 'PAID' },
                  error: null,
                }),
            }),
          }),
          update: mockUpdate,
        }),
      });

      const resExpire = await postQrisWebhook(
        makeJsonRequest('http://localhost:3000/api/webhooks/qris', 'POST', {
          order_id: 'QRIS-EXP-1',
          status_code: '202',
          gross_amount: '4000.00',
          signature_key: signMidtrans('QRIS-EXP-1', '202', '4000.00'),
          transaction_status: 'expire',
        })
      );
      expect(resExpire.status).toBe(200);
      expect(await resExpire.json()).toMatchObject({ ok: true, status: 'EXPIRED' });
      expect(mockUpdate).toHaveBeenCalledWith({ status: 'EXPIRED' });
      expect(mockUpdateEqStatus).toHaveBeenCalledWith('status', 'PENDING');

      const resAlreadyPaid = await postQrisWebhook(
        makeJsonRequest('http://localhost:3000/api/webhooks/qris', 'POST', {
          order_id: 'QRIS-PAID-1',
          status_code: '202',
          gross_amount: '4000.00',
          signature_key: signMidtrans('QRIS-PAID-1', '202', '4000.00'),
          transaction_status: 'cancel',
        })
      );
      expect(resAlreadyPaid.status).toBe(200);
      expect(await resAlreadyPaid.json()).toMatchObject({
        ok: true,
        status: 'PAID',
        idempotent: true,
      });
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /api/events/[slug]/leaderboard', () => {
    it('masks totalVotes to null, clears tickerMessages, sorts by displayNumber when frozen, and never queries jury tables', async () => {
      const queriedTables: string[] = [];
      const frozenEvent = {
        id: EVENT_ID,
        slug: 'lkbb-2026',
        name: 'LKBB 2026',
        is_active: true,
        is_frozen: true,
        voting_start_at: '2026-12-06T08:00:00.000Z',
        voting_end_at: '2026-12-06T18:00:00.000Z',
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
      };

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          queriedTables.push(table);
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: frozenEvent, error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({
                      data: [
                        { id: CAT_SMA_ID, event_id: EVENT_ID, division: 'SMA', name: 'Juara Favorit SMA', sort_order: 1 },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingents') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({
                      data: [
                        { id: 'c2', event_id: EVENT_ID, division: 'SMA', display_number: 2, school_name: 'SMAN 2', team_name: null, origin_city: null, photo_url: null },
                        { id: 'c1', event_id: EVENT_ID, division: 'SMA', display_number: 1, school_name: 'SMAN 1', team_name: null, origin_city: null, photo_url: null },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingent_vote_totals') {
            return {
              select: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({
                  data: [
                    { contingent_id: 'c2', vote_category_id: CAT_SMA_ID, total_votes: 999 },
                    { contingent_id: 'c1', vote_category_id: CAT_SMA_ID, total_votes: 10 },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'transactions') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      limit: vi.fn().mockResolvedValue({
                        data: [
                          { voter_name: 'Budi', support_message: 'Gas!', vote_quantity: 10, contingent_id: 'c2' },
                        ],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table queried: ${table}`);
        }),
      });

      const res = await getLeaderboard(
        makeJsonRequest('http://localhost:3000/api/events/lkbb-2026/leaderboard', 'GET'),
        { params: Promise.resolve({ slug: 'lkbb-2026' }) }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.event.isFrozen).toBe(true);
      expect(body.tickerMessages).toEqual([]);
      expect(body.leaderboards[0].rows.map((r: { displayNumber: number }) => r.displayNumber)).toEqual([1, 2]);
      expect(body.leaderboards[0].rows.every((r: { totalVotes: number | null }) => r.totalVotes === null)).toBe(true);
      expect(queriedTables.some((t) => t.startsWith('jury_') || t === 'contingent_penalties')).toBe(false);
    });

    it('returns ranked totals and ticker messages when not frozen', async () => {
      const activeEvent = {
        id: EVENT_ID,
        slug: 'lkbb-2026',
        name: 'LKBB 2026',
        is_active: true,
        is_frozen: false,
        voting_start_at: '2026-12-06T08:00:00.000Z',
        voting_end_at: '2026-12-06T18:00:00.000Z',
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
      };

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: activeEvent, error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({
                      data: [
                        { id: CAT_SMA_ID, event_id: EVENT_ID, division: 'SMA', name: 'Juara Favorit SMA', sort_order: 1 },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingents') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({
                      data: [
                        { id: 'c1', event_id: EVENT_ID, division: 'SMA', display_number: 1, school_name: 'SMAN 1', team_name: null, origin_city: null, photo_url: null },
                        { id: 'c2', event_id: EVENT_ID, division: 'SMA', display_number: 2, school_name: 'SMAN 2', team_name: null, origin_city: null, photo_url: null },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingent_vote_totals') {
            return {
              select: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({
                  data: [
                    { contingent_id: 'c1', vote_category_id: CAT_SMA_ID, total_votes: 50 },
                    { contingent_id: 'c2', vote_category_id: CAT_SMA_ID, total_votes: 220 },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'transactions') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      limit: vi.fn().mockResolvedValue({
                        data: [
                          { voter_name: 'Budi', support_message: 'Gas!', vote_quantity: 10, contingent_id: 'c2' },
                        ],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table queried: ${table}`);
        }),
      });

      const res = await getLeaderboard(
        makeJsonRequest('http://localhost:3000/api/events/lkbb-2026/leaderboard', 'GET'),
        { params: Promise.resolve({ slug: 'lkbb-2026' }) }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.event.isFrozen).toBe(false);
      expect(body.leaderboards[0].rows.map((r: { contingentId: string; totalVotes: number }) => [r.contingentId, r.totalVotes])).toEqual([
        ['c2', 220],
        ['c1', 50],
      ]);
      expect(body.tickerMessages).toEqual(['Budi mendukung SMAN 2 (+10 suara) — "Gas!"']);
    });
  });
});
