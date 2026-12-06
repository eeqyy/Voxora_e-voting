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

import { GET as getEvents, POST as postEvent } from '@/app/api/admin/events/route';
import {
  GET as getEventById,
  PATCH as patchEventById,
  DELETE as deleteEventById,
} from '@/app/api/admin/events/[id]/route';
import {
  GET as getContingents,
  POST as postContingent,
} from '@/app/api/admin/contingents/route';
import {
  GET as getContingentById,
  PATCH as patchContingentById,
  DELETE as deleteContingentById,
} from '@/app/api/admin/contingents/[id]/route';
import { POST as postUpload } from '@/app/api/admin/upload/route';

const ADMIN_USER = {
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'panitia@paskibra.id',
  displayName: 'Panitia Utama',
};

const EVENT_ID = '10000000-0000-4000-8000-000000000001';
const CONTINGENT_ID = '40000000-0000-4000-8000-000000000001';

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

function makeUploadRequest(formData: FormData): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/upload', {
    method: 'POST',
    body: formData,
  });
}

describe('Admin CRUD & Upload APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Admin authorization guard', () => {
    it('returns 401/403 on all admin routes when requireAdminUser returns null', async () => {
      mockRequireAdminUser.mockResolvedValue(null);

      const responses = await Promise.all([
        getEvents(),
        postEvent(makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {})),
        getEventById(makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'GET'), {
          params: Promise.resolve({ id: EVENT_ID }),
        }),
        patchEventById(
          makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {}),
          { params: Promise.resolve({ id: EVENT_ID }) }
        ),
        deleteEventById(
          makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'DELETE'),
          { params: Promise.resolve({ id: EVENT_ID }) }
        ),
        getContingents(makeJsonRequest('http://localhost:3000/api/admin/contingents', 'GET')),
        postContingent(
          makeJsonRequest('http://localhost:3000/api/admin/contingents', 'POST', {})
        ),
        getContingentById(
          makeJsonRequest(`http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`, 'GET'),
          { params: Promise.resolve({ id: CONTINGENT_ID }) }
        ),
        patchContingentById(
          makeJsonRequest(`http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`, 'PATCH', {}),
          { params: Promise.resolve({ id: CONTINGENT_ID }) }
        ),
        deleteContingentById(
          makeJsonRequest(`http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`, 'DELETE'),
          { params: Promise.resolve({ id: CONTINGENT_ID }) }
        ),
        postUpload(makeUploadRequest(new FormData())),
      ]);

      for (const res of responses) {
        expect([401, 403]).toContain(res.status);
      }
      expect(mockCreateAdminSupabase).not.toHaveBeenCalled();
    });
  });

  describe('/api/admin/events', () => {
    it('rejects juryCount outside 1..10, negative votePrice, and invalid voting window', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const badJuryLow = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-2026',
          name: 'LKBB 2026',
          votingStartAt: '2026-12-10T08:00:00Z',
          votingEndAt: '2026-12-10T18:00:00Z',
          juryCount: 0,
        })
      );
      expect(badJuryLow.status).toBe(400);

      const badJuryHigh = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-2026',
          name: 'LKBB 2026',
          votingStartAt: '2026-12-10T08:00:00Z',
          votingEndAt: '2026-12-10T18:00:00Z',
          juryCount: 11,
        })
      );
      expect(badJuryHigh.status).toBe(400);

      const badPrice = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-2026',
          name: 'LKBB 2026',
          votingStartAt: '2026-12-10T08:00:00Z',
          votingEndAt: '2026-12-10T18:00:00Z',
          votePrice: -100,
        })
      );
      expect(badPrice.status).toBe(400);

      const zeroPrice = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-2026',
          name: 'LKBB 2026',
          votingStartAt: '2026-12-10T08:00:00Z',
          votingEndAt: '2026-12-10T18:00:00Z',
          votePrice: 0,
        })
      );
      expect(zeroPrice.status).toBe(400);

      const badWindow = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-2026',
          name: 'LKBB 2026',
          votingStartAt: '2026-12-10T18:00:00Z',
          votingEndAt: '2026-12-10T08:00:00Z',
        })
      );
      expect(badWindow.status).toBe(400);

      const badVoteCategoryDivision = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-2026',
          name: 'LKBB 2026',
          votingStartAt: '2026-12-10T08:00:00Z',
          votingEndAt: '2026-12-10T18:00:00Z',
          voteCategories: [{ name: 'Terfavorit', division: 'SMK' }],
        })
      );
      expect(badVoteCategoryDivision.status).toBe(400);
    });

    it('creates an event with 4 default jury_categories when none are supplied and optional vote_categories', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const insertedEvent = {
        id: EVENT_ID,
        slug: 'lkbb-garuda-2026',
        name: 'LKBB Garuda 2026',
        is_active: true,
        voting_start_at: '2026-12-10T08:00:00Z',
        voting_end_at: '2026-12-10T18:00:00Z',
        is_frozen: false,
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
        jury_count: 4,
        jury_slot_labels: ['Juri 1', 'Juri 2', 'Juri 3', 'Juri 4'],
        is_jury_locked: false,
        created_at: '2026-12-06T00:00:00Z',
      };

      const juryInsertMock = vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({
          data: [
            { id: 'jc-1', event_id: EVENT_ID, name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
            { id: 'jc-2', event_id: EVENT_ID, name: 'Variasi & Formasi', min_score: 0, max_score: 100, sort_order: 2 },
            { id: 'jc-3', event_id: EVENT_ID, name: 'Danton', min_score: 0, max_score: 100, sort_order: 3 },
            { id: 'jc-4', event_id: EVENT_ID, name: 'Kostum & Make-up', min_score: 0, max_score: 100, sort_order: 4 },
          ],
          error: null,
        }),
      });

      const voteInsertMock = vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({
          data: [
            {
              id: 'vc-1',
              event_id: EVENT_ID,
              division: 'SMP',
              name: 'Pasukan Terfavorit SMP',
              sort_order: 1,
            },
          ],
          error: null,
        }),
      });

      const auditInsertMock = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              insert: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: insertedEvent, error: null }),
                }),
              }),
            };
          }
          if (table === 'jury_categories') {
            return { insert: juryInsertMock };
          }
          if (table === 'vote_categories') {
            return { insert: voteInsertMock };
          }
          if (table === 'audit_logs') {
            return { insert: auditInsertMock };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const res = await postEvent(
        makeJsonRequest('http://localhost:3000/api/admin/events', 'POST', {
          slug: 'lkbb-garuda-2026',
          name: 'LKBB Garuda 2026',
          votingStartAt: '2026-12-10T08:00:00Z',
          votingEndAt: '2026-12-10T18:00:00Z',
          votePrice: 2000,
          juryCount: 4,
          voteCategories: [
            { division: 'SMP', name: 'Pasukan Terfavorit SMP', sortOrder: 1 },
          ],
        })
      );

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.event.id).toBe(EVENT_ID);
      expect(json.juryCategories).toHaveLength(4);
      expect(juryInsertMock).toHaveBeenCalledWith([
        { event_id: EVENT_ID, name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
        { event_id: EVENT_ID, name: 'Variasi & Formasi', min_score: 0, max_score: 100, sort_order: 2 },
        { event_id: EVENT_ID, name: 'Danton', min_score: 0, max_score: 100, sort_order: 3 },
        { event_id: EVENT_ID, name: 'Kostum & Make-up', min_score: 0, max_score: 100, sort_order: 4 },
      ]);
      expect(voteInsertMock).toHaveBeenCalledWith([
        {
          event_id: EVENT_ID,
          division: 'SMP',
          name: 'Pasukan Terfavorit SMP',
          sort_order: 1,
        },
      ]);
      expect(auditInsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          event_id: EVENT_ID,
          actor_type: 'admin',
          actor_id: ADMIN_USER.userId,
          action: 'event.created',
          entity_type: 'event',
          entity_id: EVENT_ID,
        })
      );
    });

    it('lists events with jury_categories and vote_categories on GET', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const orderMock = vi.fn().mockResolvedValue({
        data: [
          {
            id: EVENT_ID,
            slug: 'lkbb-garuda-2026',
            name: 'LKBB Garuda 2026',
            jury_categories: [{ id: 'jc-1', name: 'PBB' }],
            vote_categories: [{ id: 'vc-1', division: 'SMP', name: 'Terfavorit' }],
          },
        ],
        error: null,
      });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            order: orderMock,
          }),
        }),
      });

      const res = await getEvents();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.events).toHaveLength(1);
      expect(json.events[0].jury_categories).toHaveLength(1);
    });
  });

  describe('/api/admin/events/[id]', () => {
    it('updates freeze, jury lock, and schedule changes and writes audit_logs', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const existingEvent = {
        id: EVENT_ID,
        slug: 'lkbb-garuda-2026',
        name: 'LKBB Garuda 2026',
        is_active: true,
        voting_start_at: '2026-12-10T08:00:00.000Z',
        voting_end_at: '2026-12-10T18:00:00.000Z',
        is_frozen: false,
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
        jury_count: 4,
        jury_slot_labels: ['Juri 1', 'Juri 2', 'Juri 3', 'Juri 4'],
        is_jury_locked: false,
      };

      const updatedEvent = {
        ...existingEvent,
        is_frozen: true,
        is_jury_locked: true,
        voting_end_at: '2026-12-10T20:00:00.000Z',
      };

      const auditInsertMock = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: existingEvent, error: null }),
                }),
              }),
              update: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({ data: updatedEvent, error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'jury_categories' || table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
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

      const res = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {
          isFrozen: true,
          isJuryLocked: true,
          votingEndAt: '2026-12-10T20:00:00Z',
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.event.is_frozen).toBe(true);
      expect(json.event.is_jury_locked).toBe(true);

      expect(auditInsertMock).toHaveBeenCalled();
      const insertedRows = auditInsertMock.mock.calls[0][0];
      const entries = Array.isArray(insertedRows) ? insertedRows : [insertedRows];
      const actions = entries.map((e: { action: string }) => e.action);
      expect(actions).toContain('event.freeze_toggled');
      expect(actions).toContain('event.jury_lock_toggled');
      expect(actions).toContain('event.schedule_updated');
      for (const entry of entries) {
        expect(entry.actor_type).toBe('admin');
        expect(entry.actor_id).toBe(ADMIN_USER.userId);
      }
    });

    it('rejects PATCH when updated votingEndAt is earlier than existing votingStartAt', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: EVENT_ID,
                  voting_start_at: '2026-12-10T08:00:00.000Z',
                  voting_end_at: '2026-12-10T18:00:00.000Z',
                  jury_count: 4,
                  jury_slot_labels: ['Juri 1', 'Juri 2', 'Juri 3', 'Juri 4'],
                },
                error: null,
              }),
            }),
          }),
        }),
      });

      const res = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {
          votingEndAt: '2026-12-10T07:00:00Z',
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(res.status).toBe(400);

      const emptyRes = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {}),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(emptyRes.status).toBe(400);
    });

    it('records event.updated alongside freeze/lock audit entries when general fields also change', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const existingEvent = {
        id: EVENT_ID,
        slug: 'lkbb-garuda-2026',
        name: 'LKBB Garuda 2026',
        is_active: true,
        voting_start_at: '2026-12-10T08:00:00.000Z',
        voting_end_at: '2026-12-10T18:00:00.000Z',
        is_frozen: false,
        vote_price: 2000,
        free_vote_enabled: true,
        paid_vote_enabled: true,
        jury_count: 4,
        jury_slot_labels: ['Juri 1', 'Juri 2', 'Juri 3', 'Juri 4'],
        is_jury_locked: false,
      };
      const updatedEvent = { ...existingEvent, is_frozen: true, name: 'LKBB Garuda Final' };
      const auditInsertMock = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: existingEvent, error: null }),
                }),
              }),
              update: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({ data: updatedEvent, error: null }),
                  }),
                }),
              }),
            };
          }
          if (table === 'jury_categories' || table === 'vote_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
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

      const res = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {
          isFrozen: true,
          name: 'LKBB Garuda Final',
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(res.status).toBe(200);
      const insertedRows = auditInsertMock.mock.calls[0][0];
      const entries = Array.isArray(insertedRows) ? insertedRows : [insertedRows];
      const actions = entries.map((e: { action: string }) => e.action);
      expect(actions).toContain('event.freeze_toggled');
      expect(actions).toContain('event.updated');
    });

    it('validates duplicate/foreign category IDs and safely swaps category names without 23505 collisions', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const CAT_A = '20000000-0000-4000-8000-000000000001';
      const CAT_B = '20000000-0000-4000-8000-000000000002';
      const FOREIGN_CAT = '20000000-0000-4000-8000-000000000999';

      const existingEvent = {
        id: EVENT_ID,
        voting_start_at: '2026-12-10T08:00:00.000Z',
        voting_end_at: '2026-12-10T18:00:00.000Z',
        jury_count: 4,
        jury_slot_labels: ['Juri 1', 'Juri 2', 'Juri 3', 'Juri 4'],
        is_frozen: false,
        is_jury_locked: false,
      };

      const eventUpdateSpy = vi.fn();
      const juryUpdatePayloads: Array<{ id: string; payload: Record<string, unknown> }> = [];

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'events') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: existingEvent, error: null }),
                }),
              }),
              update: eventUpdateSpy,
            };
          }
          if (table === 'jury_categories') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn((col: string) => {
                  if (col === 'event_id') {
                    return {
                      order: vi.fn().mockResolvedValue({ data: [], error: null }),
                      then: (resolve: (val: unknown) => void) =>
                        resolve({
                          data: [
                            { id: CAT_A, event_id: EVENT_ID, name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
                            { id: CAT_B, event_id: EVENT_ID, name: 'Danton', min_score: 0, max_score: 100, sort_order: 2 },
                          ],
                          error: null,
                        }),
                    };
                  }
                  return {};
                }),
              }),
              update: vi.fn((payload: Record<string, unknown>) => ({
                eq: vi.fn((_c: string, idVal: string) => ({
                  eq: vi.fn().mockImplementation(async () => {
                    juryUpdatePayloads.push({ id: idVal, payload });
                    return { error: null };
                  }),
                })),
              })),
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
          if (table === 'audit_logs') {
            return { insert: vi.fn().mockResolvedValue({ error: null }) };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      // Duplicate name upfront -> 400 without mutating events
      const dupNameRes = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {
          juryCategories: [
            { name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
            { name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 2 },
          ],
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(dupNameRes.status).toBe(400);
      expect(eventUpdateSpy).not.toHaveBeenCalled();

      // Foreign category id -> 400 without mutating events
      const foreignIdRes = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {
          juryCategories: [
            { id: FOREIGN_CAT, name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 1 },
          ],
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(foreignIdRes.status).toBe(400);
      expect(eventUpdateSpy).not.toHaveBeenCalled();

      // Name swap CAT_A ('PBB' -> 'Danton') & CAT_B ('Danton' -> 'PBB') parks temp names before final rename
      const swapRes = await patchEventById(
        makeJsonRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`, 'PATCH', {
          juryCategories: [
            { id: CAT_A, name: 'Danton', minScore: 0, maxScore: 100, sortOrder: 1 },
            { id: CAT_B, name: 'PBB', minScore: 0, maxScore: 100, sortOrder: 2 },
          ],
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(swapRes.status).toBe(200);
      expect(
        juryUpdatePayloads.some(
          (entry) =>
            typeof entry.payload.name === 'string' &&
            entry.payload.name.startsWith('__tmp_swap_')
        )
      ).toBe(true);
      expect(juryUpdatePayloads.slice(-2)).toEqual([
        {
          id: CAT_A,
          payload: { name: 'Danton', min_score: 0, max_score: 100, sort_order: 1 },
        },
        {
          id: CAT_B,
          payload: { name: 'PBB', min_score: 0, max_score: 100, sort_order: 2 },
        },
      ]);
    });
  });

  describe('/api/admin/contingents & /api/admin/contingents/[id]', () => {
    it('requires division SMP|SMA and displayNumber >= 1', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const invalidDivision = await postContingent(
        makeJsonRequest('http://localhost:3000/api/admin/contingents', 'POST', {
          eventId: EVENT_ID,
          division: 'SD',
          displayNumber: 1,
          schoolName: 'SDN 1 Bandung',
        })
      );
      expect(invalidDivision.status).toBe(400);

      const invalidDisplayNumber = await postContingent(
        makeJsonRequest('http://localhost:3000/api/admin/contingents', 'POST', {
          eventId: EVENT_ID,
          division: 'SMP',
          displayNumber: 0,
          schoolName: 'SMPN 1 Bandung',
        })
      );
      expect(invalidDisplayNumber.status).toBe(400);
    });

    it('maps PostgreSQL 23505 unique violation on (event_id, division, display_number) to HTTP 409', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'contingents') {
            return {
              insert: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: null,
                    error: {
                      code: '23505',
                      message:
                        'duplicate key value violates unique constraint "contingents_event_id_division_display_number_key"',
                    },
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const res = await postContingent(
        makeJsonRequest('http://localhost:3000/api/admin/contingents', 'POST', {
          eventId: EVENT_ID,
          division: 'SMP',
          displayNumber: 1,
          schoolName: 'SMPN 1 Bandung',
          teamName: 'Pasbara A',
        })
      );

      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.error).toMatch(/duplicate|sudah digunakan|already exists/i);

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn().mockReturnValue({
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: { code: '23505', message: 'duplicate key' },
                }),
              }),
            }),
          }),
        }),
      });

      const patchConflict = await patchContingentById(
        makeJsonRequest(
          `http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`,
          'PATCH',
          { displayNumber: 2 }
        ),
        { params: Promise.resolve({ id: CONTINGENT_ID }) }
      );
      expect(patchConflict.status).toBe(409);
    });

    it('creates contingent and records audit_logs on POST, and deletes on DELETE', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const createdContingent = {
        id: CONTINGENT_ID,
        event_id: EVENT_ID,
        division: 'SMA',
        display_number: 2,
        school_name: 'SMAN 3 Bandung',
        team_name: 'Bramasta Garuda',
        origin_city: 'Kota Bandung',
        photo_url: null,
      };

      const auditInsertMock = vi.fn().mockResolvedValue({ error: null });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'contingents') {
            return {
              insert: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: createdContingent, error: null }),
                }),
              }),
              delete: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: createdContingent, error: null }),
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

      const createRes = await postContingent(
        makeJsonRequest('http://localhost:3000/api/admin/contingents', 'POST', {
          eventId: EVENT_ID,
          division: 'SMA',
          displayNumber: 2,
          schoolName: 'SMAN 3 Bandung',
          teamName: 'Bramasta Garuda',
          originCity: 'Kota Bandung',
        })
      );
      expect(createRes.status).toBe(201);
      const createJson = await createRes.json();
      expect(createJson.contingent.id).toBe(CONTINGENT_ID);

      const deleteRes = await deleteContingentById(
        makeJsonRequest(`http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`, 'DELETE'),
        { params: Promise.resolve({ id: CONTINGENT_ID }) }
      );
      expect(deleteRes.status).toBe(200);
      expect(auditInsertMock).toHaveBeenCalledTimes(2);
      expect(auditInsertMock).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          event_id: EVENT_ID,
          actor_type: 'admin',
          action: 'contingent.created',
          entity_id: CONTINGENT_ID,
        })
      );
      expect(auditInsertMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          event_id: EVENT_ID,
          actor_type: 'admin',
          action: 'contingent.deleted',
          entity_id: CONTINGENT_ID,
        })
      );
    });

    it('preserves omitted nullable fields on partial PATCH, rejects {} and unsafe photoUrl', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const emptyPatchRes = await patchContingentById(
        makeJsonRequest(
          `http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`,
          'PATCH',
          {}
        ),
        { params: Promise.resolve({ id: CONTINGENT_ID }) }
      );
      expect(emptyPatchRes.status).toBe(400);

      const xssPhotoRes = await postContingent(
        makeJsonRequest('http://localhost:3000/api/admin/contingents', 'POST', {
          eventId: EVENT_ID,
          division: 'SMP',
          displayNumber: 1,
          schoolName: 'SMPN 1 Bandung',
          photoUrl: 'javascript:alert(1)',
        })
      );
      expect(xssPhotoRes.status).toBe(400);

      const xssPatchPhotoRes = await patchContingentById(
        makeJsonRequest(
          `http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`,
          'PATCH',
          { photoUrl: 'javascript:alert(1)' }
        ),
        { params: Promise.resolve({ id: CONTINGENT_ID }) }
      );
      expect(xssPatchPhotoRes.status).toBe(400);

      const updateSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: CONTINGENT_ID,
                event_id: EVENT_ID,
                division: 'SMA',
                display_number: 2,
                school_name: 'SMAN 5 Bandung',
                team_name: 'Bramasta Garuda',
                origin_city: 'Kota Bandung',
                photo_url: 'https://example.supabase.co/storage/v1/object/public/contingent-photos/a.jpg',
              },
              error: null,
            }),
          }),
        }),
      });

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          if (table === 'contingents') {
            return { update: updateSpy };
          }
          if (table === 'audit_logs') {
            return { insert: vi.fn().mockResolvedValue({ error: null }) };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      });

      const partialPatchRes = await patchContingentById(
        makeJsonRequest(
          `http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`,
          'PATCH',
          { schoolName: 'SMAN 5 Bandung' }
        ),
        { params: Promise.resolve({ id: CONTINGENT_ID }) }
      );

      expect(partialPatchRes.status).toBe(200);
      expect(updateSpy).toHaveBeenCalledWith({ school_name: 'SMAN 5 Bandung' });

      // Explicit null clears team_name while leaving omitted origin_city/photo_url untouched
      const clearTeamNameRes = await patchContingentById(
        makeJsonRequest(
          `http://localhost:3000/api/admin/contingents/${CONTINGENT_ID}`,
          'PATCH',
          { teamName: '' }
        ),
        { params: Promise.resolve({ id: CONTINGENT_ID }) }
      );
      expect(clearTeamNameRes.status).toBe(200);
      expect(updateSpy).toHaveBeenLastCalledWith({ team_name: null });
    });
  });

  describe('/api/admin/upload', () => {
    it('rejects files exceeding 2MB and MIME-spoofed files whose magic bytes do not match', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const oversizedBytes = new Uint8Array(2 * 1024 * 1024 + 1);
      oversizedBytes[0] = 0xff;
      oversizedBytes[1] = 0xd8;
      oversizedBytes[2] = 0xff;
      const oversizedForm = new FormData();
      oversizedForm.append('eventId', EVENT_ID);
      oversizedForm.append('file', new File([oversizedBytes], 'huge.jpg', { type: 'image/jpeg' }));

      const oversizedRes = await postUpload(makeUploadRequest(oversizedForm));
      expect(oversizedRes.status).toBe(413);

      const spoofedForm = new FormData();
      spoofedForm.append('eventId', EVENT_ID);
      spoofedForm.append(
        'file',
        new File([new TextEncoder().encode('<svg>evil</svg>')], 'photo.jpg', {
          type: 'image/jpeg',
        })
      );
      const spoofedRes = await postUpload(makeUploadRequest(spoofedForm));
      expect(spoofedRes.status).toBe(400);

      // PNG magic bytes disguised with image/jpeg declared MIME
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const mismatchForm = new FormData();
      mismatchForm.append('eventId', EVENT_ID);
      mismatchForm.append('file', new File([pngBytes], 'fake.jpg', { type: 'image/jpeg' }));
      const mismatchRes = await postUpload(makeUploadRequest(mismatchForm));
      expect(mismatchRes.status).toBe(400);
    });

    it('returns 404 when eventId does not exist in events before uploading to storage', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const uploadMock = vi.fn();
      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          expect(table).toBe('events');
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          };
        }),
        storage: {
          from: vi.fn(() => ({
            upload: uploadMock,
          })),
        },
      });

      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      const form = new FormData();
      form.append('eventId', EVENT_ID);
      form.append('file', new File([jpegBytes], 'team.jpg', { type: 'image/jpeg' }));

      const res = await postUpload(makeUploadRequest(form));
      expect(res.status).toBe(404);
      expect(uploadMock).not.toHaveBeenCalled();
    });

    it('validates magic bytes and uploads JPEG/PNG/WebP under server-generated UUID path', async () => {
      mockRequireAdminUser.mockResolvedValue(ADMIN_USER);

      const uploadMock = vi.fn().mockResolvedValue({ data: { path: 'ok' }, error: null });
      const getPublicUrlMock = vi.fn((path: string) => ({
        data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/contingent-photos/${path}` },
      }));

      mockCreateAdminSupabase.mockReturnValue({
        from: vi.fn((table: string) => {
          expect(table).toBe('events');
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: EVENT_ID }, error: null }),
              }),
            }),
          };
        }),
        storage: {
          from: vi.fn((bucket: string) => {
            expect(bucket).toBe('contingent-photos');
            return {
              upload: uploadMock,
              getPublicUrl: getPublicUrlMock,
            };
          }),
        },
      });

      // WebP: RIFF....WEBP
      const webpBytes = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50,
      ]);
      const form = new FormData();
      form.append('eventId', EVENT_ID);
      form.append('file', new File([webpBytes], '../../evil-client-name.exe', { type: 'image/webp' }));

      const res = await postUpload(makeUploadRequest(form));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.path).toMatch(
        new RegExp(`^contingents/${EVENT_ID}/[0-9a-f-]{36}\\.webp$`)
      );
      expect(json.publicUrl).toContain(json.path);
      expect(uploadMock).toHaveBeenCalledWith(
        json.path,
        expect.any(Buffer),
        expect.objectContaining({ contentType: 'image/webp', upsert: false })
      );

      // JPEG: FF D8 FF
      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      const jpegForm = new FormData();
      jpegForm.append('eventId', EVENT_ID);
      jpegForm.append('file', new File([jpegBytes], 'team.jpg', { type: 'image/jpeg' }));
      const jpegRes = await postUpload(makeUploadRequest(jpegForm));
      expect(jpegRes.status).toBe(201);
      const jpegJson = await jpegRes.json();
      expect(jpegJson.path).toMatch(
        new RegExp(`^contingents/${EVENT_ID}/[0-9a-f-]{36}\\.jpg$`)
      );

      // PNG: 89 50 4E 47
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const pngForm = new FormData();
      pngForm.append('eventId', EVENT_ID);
      pngForm.append('file', new File([pngBytes], 'team.png', { type: 'image/png' }));
      const pngRes = await postUpload(makeUploadRequest(pngForm));
      expect(pngRes.status).toBe(201);
      const pngJson = await pngRes.json();
      expect(pngJson.path).toMatch(
        new RegExp(`^contingents/${EVENT_ID}/[0-9a-f-]{36}\\.png$`)
      );
    });
  });
});
