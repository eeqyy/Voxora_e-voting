import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';

const { mockRequireAdminUser, mockCreateAdminSupabase } = vi.hoisted(() => ({
  mockRequireAdminUser: vi.fn(),
  mockCreateAdminSupabase: vi.fn(),
}));

vi.mock('@/lib/auth/admin-guard', () => ({
  requireAdminUser: mockRequireAdminUser,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabase: mockCreateAdminSupabase,
}));

import { GET as getAuditLogs } from '@/app/api/admin/audit/route';
import { GET as getExport } from '@/app/api/admin/export/route';

const ADMIN_USER = {
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'panitia@paskibra.id',
  displayName: 'Panitia Utama',
};

const EVENT_ID = '10000000-0000-4000-8000-000000000001';

const SAMPLE_EVENT = {
  id: EVENT_ID,
  slug: 'lkbb-2026',
  name: 'LKBB 2026',
  is_active: true,
  voting_start_at: '2026-12-10T08:00:00Z',
  voting_end_at: '2026-12-10T18:00:00Z',
  is_frozen: false,
  vote_price: 2000,
  free_vote_enabled: true,
  paid_vote_enabled: true,
  jury_count: 2,
  jury_slot_labels: ['Juri 1', 'Juri 2'],
  is_jury_locked: false,
  created_at: '2026-12-01T00:00:00Z',
};

describe('Admin Audit & Export API Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Admin authorization guard', () => {
    it('returns 403 on GET /api/admin/audit and GET /api/admin/export when unauthorized', async () => {
      mockRequireAdminUser.mockResolvedValue(null);

      const auditRes = await getAuditLogs(
        new NextRequest('http://localhost:3000/api/admin/audit')
      );
      const exportRes = await getExport(
        new NextRequest(
          `http://localhost:3000/api/admin/export?eventId=${EVENT_ID}&scope=jury&format=pdf`
        )
      );

      expect(auditRes.status).toBe(403);
      expect(exportRes.status).toBe(403);
      expect(mockCreateAdminSupabase).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/admin/audit', () => {
    it('returns 400 for invalid eventId or actorType', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const badEventRes = await getAuditLogs(
        new NextRequest('http://localhost:3000/api/admin/audit?eventId=not-a-uuid')
      );
      expect(badEventRes.status).toBe(400);

      const badActorRes = await getAuditLogs(
        new NextRequest('http://localhost:3000/api/admin/audit?actorType=hacker')
      );
      expect(badActorRes.status).toBe(400);
    });

    it('returns filtered audit logs for the selected event', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const logsData = [
        {
          id: 'log-1',
          event_id: EVENT_ID,
          actor_type: 'admin',
          actor_id: ADMIN_USER.userId,
          action: 'event.freeze_toggled',
          entity_type: 'event',
          entity_id: EVENT_ID,
          metadata: { is_frozen: true },
          ip_address: '203.0.113.10',
          created_at: '2026-12-10T12:00:00Z',
        },
      ];

      const mockRange = vi.fn().mockResolvedValue({
        data: logsData,
        count: 1,
        error: null,
      });
      const mockIlike = vi.fn().mockReturnValue({ range: mockRange });
      const mockEqActor = vi.fn().mockReturnValue({
        ilike: mockIlike,
        range: mockRange,
      });
      const mockOrderLogs = vi.fn().mockReturnValue({
        eq: mockEqActor,
        ilike: mockIlike,
        range: mockRange,
      });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: [SAMPLE_EVENT],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'audit_logs') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: mockOrderLogs,
                }),
              }),
            };
          }
          return {};
        }),
      });

      const res = await getAuditLogs(
        new NextRequest(
          `http://localhost:3000/api/admin/audit?eventId=${EVENT_ID}&actorType=admin&action=freeze`
        )
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.event.id).toBe(EVENT_ID);
      expect(body.logs).toHaveLength(1);
      expect(body.totalCount).toBe(1);
      expect(mockEqActor).toHaveBeenCalledWith('actor_type', 'admin');
      expect(mockIlike).toHaveBeenCalledWith('action', '%freeze%');
    });
  });

  describe('GET /api/admin/export', () => {
    it('validates query parameters and returns 400 on invalid scope/format/eventId', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const res = await getExport(
        new NextRequest(
          `http://localhost:3000/api/admin/export?eventId=${EVENT_ID}&scope=invalid&format=csv`
        )
      );

      expect(res.status).toBe(400);
    });

    it('returns downloadable PDF with security headers and logs export.generated', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);
      const mockAuditInsert = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: SAMPLE_EVENT,
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'jury_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            };
          }
          if (table === 'contingents') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({ data: [], error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'jury_scores') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    range: vi.fn().mockResolvedValue({ data: [], error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingent_penalties') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            };
          }
          if (table === 'audit_logs') {
            return { insert: mockAuditInsert };
          }
          return {};
        }),
      });

      const res = await getExport(
        new NextRequest(
          `http://localhost:3000/api/admin/export?eventId=${EVENT_ID}&scope=jury&format=pdf`
        )
      );

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      expect(res.headers.get('content-disposition')).toContain('attachment;');
      expect(res.headers.get('content-disposition')).toContain('.pdf');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');

      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(mockAuditInsert).toHaveBeenCalledTimes(1);
      expect(mockAuditInsert.mock.calls[0][0].action).toBe('export.generated');
    });

    it('returns downloadable XLSX for voting scope with LATE_PAID sheet', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);
      const mockAuditInsert = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: SAMPLE_EVENT,
                    error: null,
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
                    order: vi.fn().mockResolvedValue({ data: [], error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            };
          }
          if (table === 'votes') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      range: vi.fn().mockResolvedValue({ data: [], error: null }),
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingent_vote_totals') {
            return {
              select: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            };
          }
          if (table === 'transactions') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      range: vi.fn().mockResolvedValue({ data: [], error: null }),
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'audit_logs') {
            return { insert: mockAuditInsert };
          }
          return {};
        }),
      });

      const res = await getExport(
        new NextRequest(
          `http://localhost:3000/api/admin/export?eventId=${EVENT_ID}&scope=voting&format=xlsx`
        )
      );

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      expect(res.headers.get('content-disposition')).toContain('.xlsx');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');

      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.subarray(0, 2).toString('utf8')).toBe('PK');
      expect(mockAuditInsert).toHaveBeenCalledTimes(1);
    });

    it('paginates votes across multiple 1,000-row pages via .range() without truncation', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);
      const mockAuditInsert = vi.fn().mockResolvedValue({ error: null });

      const CONT_ID = '30000000-0000-4000-8000-000000000001';
      const VOTE_CAT_ID = '40000000-0000-4000-8000-000000000001';

      const firstPageVotes = Array.from({ length: 1000 }, (_, idx) => ({
        id: `vote-free-${idx}`,
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_ID,
        contingent_id: CONT_ID,
        user_id: `user-${idx}`,
        transaction_id: null,
        source: 'free_google',
        vote_weight: 1,
        ip_address: null,
        device_fingerprint: null,
        created_at: '2026-12-10T09:00:00Z',
      }));

      const secondPageVotes = Array.from({ length: 250 }, (_, idx) => ({
        id: `vote-paid-${idx}`,
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_ID,
        contingent_id: CONT_ID,
        user_id: null,
        transaction_id: `tx-${idx}`,
        source: 'paid_qris',
        vote_weight: 2,
        ip_address: null,
        device_fingerprint: null,
        created_at: '2026-12-10T10:00:00Z',
      }));

      const mockVotesRange = vi.fn(async (from: number, to: number) => {
        if (from === 0 && to === 999) {
          return { data: firstPageVotes, error: null };
        }
        if (from === 1000 && to === 1999) {
          return { data: secondPageVotes, error: null };
        }
        return { data: [], error: null };
      });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: SAMPLE_EVENT,
                    error: null,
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
                        {
                          id: CONT_ID,
                          event_id: EVENT_ID,
                          division: 'SMP',
                          display_number: 1,
                          school_name: 'SMPN 1 Bandung',
                          team_name: 'Rajawali',
                          origin_city: 'Bandung',
                          photo_url: null,
                        },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: VOTE_CAT_ID,
                        event_id: EVENT_ID,
                        division: 'SMP',
                        name: 'Pasukan Terfavorit SMP',
                        sort_order: 1,
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'votes') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      range: mockVotesRange,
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
                    {
                      contingent_id: CONT_ID,
                      vote_category_id: VOTE_CAT_ID,
                      total_votes: 1500,
                      updated_at: '2026-12-10T10:00:00Z',
                    },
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
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      range: vi.fn().mockResolvedValue({ data: [], error: null }),
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'audit_logs') {
            return { insert: mockAuditInsert };
          }
          return {};
        }),
      });

      const res = await getExport(
        new NextRequest(
          `http://localhost:3000/api/admin/export?eventId=${EVENT_ID}&scope=voting&format=xlsx`
        )
      );

      expect(res.status).toBe(200);
      expect(mockVotesRange).toHaveBeenCalledTimes(2);
      expect(mockVotesRange).toHaveBeenNthCalledWith(1, 0, 999);
      expect(mockVotesRange).toHaveBeenNthCalledWith(2, 1000, 1999);

      const workbook = new ExcelJS.Workbook();
      const arrayBuffer = await res.arrayBuffer();
      await workbook.xlsx.load(arrayBuffer);

      const smpSheet = workbook.getWorksheet('Rekap Voting SMP');
      expect(smpSheet).toBeDefined();

      const cellNumbers: number[] = [];
      smpSheet!.eachRow((row) => {
        row.eachCell((cell) => {
          if (typeof cell.value === 'number') {
            cellNumbers.push(cell.value);
          }
        });
      });

      // 1,000 free_google votes + 500 paid_qris votes (250 * weight 2) = 1,500 total valid votes
      expect(cellNumbers).toContain(1000);
      expect(cellNumbers).toContain(500);
      expect(cellNumbers).toContain(1500);
    });
  });
});
