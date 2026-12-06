import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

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

import { GET as getScoring, POST as postScoring } from '@/app/api/admin/scoring/route';
import {
  GET as getPenalties,
  POST as postPenalty,
  DELETE as deletePenalty,
} from '@/app/api/admin/penalties/route';

const ADMIN_USER = {
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'panitia@paskibra.id',
  displayName: 'Panitia Utama',
};

const EVENT_ID = '10000000-0000-4000-8000-000000000001';
const CONTINGENT_ID = '40000000-0000-4000-8000-000000000001';
const CAT_PBB_ID = '20000000-0000-4000-8000-000000000001';
const CAT_DANTON_ID = '20000000-0000-4000-8000-000000000002';
const PENALTY_ID = '50000000-0000-4000-8000-000000000001';

function makeJsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.10',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('Admin Jury Scoring & Penalties APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Admin authorization guard', () => {
    it('returns 403 on all scoring & penalty routes when requireAdminUser returns null', async () => {
      mockRequireAdminUser.mockResolvedValue(null);

      const responses = await Promise.all([
        getScoring(makeJsonRequest('http://localhost:3000/api/admin/scoring', 'GET')),
        postScoring(makeJsonRequest('http://localhost:3000/api/admin/scoring', 'POST', {})),
        getPenalties(makeJsonRequest('http://localhost:3000/api/admin/penalties', 'GET')),
        postPenalty(makeJsonRequest('http://localhost:3000/api/admin/penalties', 'POST', {})),
        deletePenalty(
          makeJsonRequest(`http://localhost:3000/api/admin/penalties?id=${PENALTY_ID}`, 'DELETE')
        ),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(403);
      }
      expect(mockCreateAdminSupabase).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/admin/scoring', () => {
    it('returns active event scoring data and division rankings', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const eventsData = [
        {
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
          created_at: '2026-12-06T00:00:00Z',
        },
      ];

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: eventsData, error: null }),
              }),
            };
          }
          if (table === 'jury_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({
                    data: [
                      { id: CAT_PBB_ID, event_id: EVENT_ID, name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
                      { id: CAT_DANTON_ID, event_id: EVENT_ID, name: 'Danton', min_score: 0, max_score: 100, sort_order: 2 },
                    ],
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
                        { id: CONTINGENT_ID, event_id: EVENT_ID, division: 'SMA', display_number: 1, school_name: 'SMAN 1', team_name: null, origin_city: null, photo_url: null },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'jury_scores') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({
                  data: [
                    { id: 's1', event_id: EVENT_ID, contingent_id: CONTINGENT_ID, jury_category_id: CAT_PBB_ID, jury_slot: 1, score: 85, notes: null, updated_by: ADMIN_USER.userId, updated_at: '2026-12-06T10:00:00Z' },
                    { id: 's2', event_id: EVENT_ID, contingent_id: CONTINGENT_ID, jury_category_id: CAT_DANTON_ID, jury_slot: 1, score: 90, notes: null, updated_by: ADMIN_USER.userId, updated_at: '2026-12-06T10:00:00Z' },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'contingent_penalties') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({
                    data: [
                      { id: PENALTY_ID, event_id: EVENT_ID, contingent_id: CONTINGENT_ID, reason: 'Telat', points: 5, created_by: ADMIN_USER.userId, created_at: '2026-12-06T10:05:00Z' },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const res = await getScoring(
        makeJsonRequest(`http://localhost:3000/api/admin/scoring?eventId=${EVENT_ID}&division=SMA`, 'GET')
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.event.id).toBe(EVENT_ID);
      expect(json.rankings.overallRankings).toHaveLength(1);
      expect(json.rankings.overallRankings[0].finalScore).toBe(170);
      expect(json.rankings.overallRankings[0].completedSlots).toBe(1);
    });
  });

  describe('POST /api/admin/scoring', () => {
    it('returns HTTP 409 when expectedUpdatedAt mismatches and forceOverwrite is false, including current slot scores', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          ok: false,
          code: 'SCORE_CONFLICT',
          message: 'Slot has already been filled or modified by another device',
          current_updated_at: '2026-12-06T10:20:00.000Z',
          current_total_score: 172,
        },
        error: null,
      });

      mockCreateAdminSupabase.mockReturnValue({
        rpc: rpcMock,
        from: vi.fn((table: string) => {
          if (table === 'jury_scores') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    eq: vi.fn().mockResolvedValue({
                      data: [
                        { jury_category_id: CAT_PBB_ID, score: 87, notes: 'Bagus', updated_at: '2026-12-06T10:20:00.000Z' },
                        { jury_category_id: CAT_DANTON_ID, score: 85, notes: 'Bagus', updated_at: '2026-12-06T10:20:00.000Z' },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const res = await postScoring(
        makeJsonRequest('http://localhost:3000/api/admin/scoring', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          jurySlot: 1,
          scores: {
            [CAT_PBB_ID]: 90,
            [CAT_DANTON_ID]: 88,
          },
          expectedUpdatedAt: '2026-12-06T10:00:00.000Z',
          forceOverwrite: false,
        })
      );

      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('SCORE_CONFLICT');
      expect(json.currentUpdatedAt).toBe('2026-12-06T10:20:00.000Z');
      expect(json.currentTotalScore).toBe(172);
      expect(json.currentScores).toEqual({
        [CAT_PBB_ID]: 87,
        [CAT_DANTON_ID]: 85,
      });
    });

    it('returns HTTP 400 when jury categories are incomplete (partial save)', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          ok: false,
          code: 'INCOMPLETE_OR_INVALID_SCORES',
          message: 'All jury categories are required (missing or invalid: Danton)',
        },
        error: null,
      });

      mockCreateAdminSupabase.mockReturnValue({ rpc: rpcMock });

      const res = await postScoring(
        makeJsonRequest('http://localhost:3000/api/admin/scoring', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          jurySlot: 1,
          scores: {
            [CAT_PBB_ID]: 90,
          },
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('INCOMPLETE_OR_INVALID_SCORES');
    });

    it('returns HTTP 423 when event is_jury_locked is true', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          ok: false,
          code: 'JURY_LOCKED',
          message: 'Jury scores are locked for this event',
        },
        error: null,
      });

      mockCreateAdminSupabase.mockReturnValue({ rpc: rpcMock });

      const res = await postScoring(
        makeJsonRequest('http://localhost:3000/api/admin/scoring', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          jurySlot: 1,
          scores: {
            [CAT_PBB_ID]: 90,
            [CAT_DANTON_ID]: 85,
          },
        })
      );

      expect(res.status).toBe(423);
      const json = await res.json();
      expect(json.code).toBe('JURY_LOCKED');
    });

    it('returns HTTP 200 with updatedAt and totalSlotScore when save succeeds (including forceOverwrite)', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          ok: true,
          code: 'SCORES_SAVED',
          updated_at: '2026-12-06T10:30:00.000Z',
          total_slot_score: 178,
        },
        error: null,
      });

      mockCreateAdminSupabase.mockReturnValue({ rpc: rpcMock });

      const res = await postScoring(
        makeJsonRequest('http://localhost:3000/api/admin/scoring', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          jurySlot: 1,
          scores: {
            [CAT_PBB_ID]: 90,
            [CAT_DANTON_ID]: 88,
          },
          notes: 'Mantap',
          expectedUpdatedAt: '2026-12-06T10:20:00.000Z',
          forceOverwrite: true,
        })
      );

      expect(res.status).toBe(200);
      expect(rpcMock).toHaveBeenCalledWith('save_jury_slot_scores', {
        p_event_id: EVENT_ID,
        p_contingent_id: CONTINGENT_ID,
        p_jury_slot: 1,
        p_scores_json: {
          [CAT_PBB_ID]: 90,
          [CAT_DANTON_ID]: 88,
        },
        p_notes: 'Mantap',
        p_admin_id: ADMIN_USER.userId,
        p_expected_updated_at: '2026-12-06T10:20:00.000Z',
        p_force_overwrite: true,
      });
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.code).toBe('SCORES_SAVED');
      expect(json.updatedAt).toBe('2026-12-06T10:30:00.000Z');
      expect(json.totalSlotScore).toBe(178);
    });
  });

  describe('POST & DELETE /api/admin/penalties', () => {
    it('returns HTTP 423 on POST and DELETE when events.is_jury_locked is true', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: EVENT_ID, is_jury_locked: true },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'contingent_penalties') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: PENALTY_ID, event_id: EVENT_ID, contingent_id: CONTINGENT_ID, reason: 'Overtime', points: 5 },
                    error: null,
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const postRes = await postPenalty(
        makeJsonRequest('http://localhost:3000/api/admin/penalties', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          reason: 'Melewati garis',
          points: 5,
        })
      );
      expect(postRes.status).toBe(423);

      const deleteRes = await deletePenalty(
        makeJsonRequest(`http://localhost:3000/api/admin/penalties?id=${PENALTY_ID}`, 'DELETE')
      );
      expect(deleteRes.status).toBe(423);
    });

    it('creates penalty and deletes penalty while recording audit_logs when unlocked', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const createdPenalty = {
        id: PENALTY_ID,
        event_id: EVENT_ID,
        contingent_id: CONTINGENT_ID,
        reason: 'Melewati batas waktu',
        points: 10,
        created_by: ADMIN_USER.userId,
        created_at: '2026-12-06T11:00:00Z',
      };
      const auditInsertMock = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: EVENT_ID, is_jury_locked: false },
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
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: CONTINGENT_ID, event_id: EVENT_ID },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contingent_penalties') {
            return {
              insert: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: createdPenalty, error: null }),
                }),
              }),
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: createdPenalty, error: null }),
                }),
              }),
              delete: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: createdPenalty, error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'audit_logs') {
            return { insert: auditInsertMock };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const postRes = await postPenalty(
        makeJsonRequest('http://localhost:3000/api/admin/penalties', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          reason: 'Melewati batas waktu',
          points: 10,
        })
      );
      expect(postRes.status).toBe(201);
      expect(auditInsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          event_id: EVENT_ID,
          actor_type: 'admin',
          actor_id: ADMIN_USER.userId,
          action: 'penalty.created',
          entity_type: 'contingent_penalty',
          entity_id: PENALTY_ID,
        })
      );

      const deleteRes = await deletePenalty(
        makeJsonRequest(`http://localhost:3000/api/admin/penalties?id=${PENALTY_ID}`, 'DELETE')
      );
      expect(deleteRes.status).toBe(200);
      expect(auditInsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          event_id: EVENT_ID,
          actor_type: 'admin',
          actor_id: ADMIN_USER.userId,
          action: 'penalty.deleted',
          entity_type: 'contingent_penalty',
          entity_id: PENALTY_ID,
        })
      );
    });

    it('returns HTTP 400 on invalid penalty payload or invalid DELETE id', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const badPost = await postPenalty(
        makeJsonRequest('http://localhost:3000/api/admin/penalties', 'POST', {
          eventId: EVENT_ID,
          contingentId: CONTINGENT_ID,
          reason: '   ',
          points: 0,
        })
      );
      expect(badPost.status).toBe(400);

      const badDelete = await deletePenalty(
        makeJsonRequest('http://localhost:3000/api/admin/penalties?id=not-a-uuid', 'DELETE')
      );
      expect(badDelete.status).toBe(400);
      expect(mockCreateAdminSupabase).not.toHaveBeenCalled();
    });
  });
});
