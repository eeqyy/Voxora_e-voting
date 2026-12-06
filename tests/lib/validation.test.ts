import { describe, it, expect } from 'vitest';
import {
  freeVoteSchema,
  createQrisSchema,
  saveJurySlotSchema,
  createEventSchema,
  updateEventSchema,
  createContingentSchema,
  updateContingentSchema,
} from '@/lib/validation';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';

describe('freeVoteSchema', () => {
  it('accepts valid free vote payload', () => {
    const parsed = freeVoteSchema.safeParse({
      eventId: UUID_1,
      voteCategoryId: UUID_2,
      contingentId: UUID_3,
      deviceFingerprint: 'fp-abc-123',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects non-UUID identifiers', () => {
    const parsed = freeVoteSchema.safeParse({
      eventId: 'not-a-uuid',
      voteCategoryId: UUID_2,
      contingentId: UUID_3,
    });
    expect(parsed.success).toBe(false);
  });
});

describe('createQrisSchema', () => {
  it('accepts voteQuantity between 1 and 100 with optional voter metadata', () => {
    const parsed = createQrisSchema.safeParse({
      eventId: UUID_1,
      voteCategoryId: UUID_2,
      contingentId: UUID_3,
      voteQuantity: 25,
      voterName: 'Alumni 2020',
      supportMessage: 'Semangat Garuda!',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects voteQuantity <= 0, > 100, or non-integer', () => {
    expect(
      createQrisSchema.safeParse({
        eventId: UUID_1,
        voteCategoryId: UUID_2,
        contingentId: UUID_3,
        voteQuantity: 0,
      }).success
    ).toBe(false);

    expect(
      createQrisSchema.safeParse({
        eventId: UUID_1,
        voteCategoryId: UUID_2,
        contingentId: UUID_3,
        voteQuantity: 101,
      }).success
    ).toBe(false);

    expect(
      createQrisSchema.safeParse({
        eventId: UUID_1,
        voteCategoryId: UUID_2,
        contingentId: UUID_3,
        voteQuantity: 2.5,
      }).success
    ).toBe(false);
  });
});

describe('saveJurySlotSchema', () => {
  it('accepts valid jury slot score map with expectedUpdatedAt and forceOverwrite', () => {
    const parsed = saveJurySlotSchema.safeParse({
      eventId: UUID_1,
      contingentId: UUID_2,
      jurySlot: 1,
      scores: {
        [UUID_3]: 88,
        [UUID_4]: 92,
      },
      notes: 'Formasi rapi',
      expectedUpdatedAt: '2026-12-06T10:15:30.123+00:00',
      forceOverwrite: false,
    });
    expect(parsed.success).toBe(true);
  });

  it('defaults forceOverwrite to false when omitted', () => {
    const parsed = saveJurySlotSchema.parse({
      eventId: UUID_1,
      contingentId: UUID_2,
      jurySlot: 2,
      scores: { [UUID_3]: 80 },
    });
    expect(parsed.forceOverwrite).toBe(false);
  });

  it('rejects empty scores map, non-integer scores, or invalid jurySlot', () => {
    expect(
      saveJurySlotSchema.safeParse({
        eventId: UUID_1,
        contingentId: UUID_2,
        jurySlot: 1,
        scores: {},
      }).success
    ).toBe(false);

    expect(
      saveJurySlotSchema.safeParse({
        eventId: UUID_1,
        contingentId: UUID_2,
        jurySlot: 1,
        scores: { [UUID_3]: 85.5 },
      }).success
    ).toBe(false);

    expect(
      saveJurySlotSchema.safeParse({
        eventId: UUID_1,
        contingentId: UUID_2,
        jurySlot: 0,
        scores: { [UUID_3]: 85 },
      }).success
    ).toBe(false);
  });

  it('rejects scores exceeding 1_000_000 to prevent 32-bit integer overflow', () => {
    expect(
      saveJurySlotSchema.safeParse({
        eventId: UUID_1,
        contingentId: UUID_2,
        jurySlot: 1,
        scores: { [UUID_3]: 1_000_000 },
      }).success
    ).toBe(true);

    expect(
      saveJurySlotSchema.safeParse({
        eventId: UUID_1,
        contingentId: UUID_2,
        jurySlot: 1,
        scores: { [UUID_3]: 1_000_001 },
      }).success
    ).toBe(false);

    expect(
      saveJurySlotSchema.safeParse({
        eventId: UUID_1,
        contingentId: UUID_2,
        jurySlot: 1,
        scores: { [UUID_3]: 999_999_999_999 },
      }).success
    ).toBe(false);
  });
});

describe('Admin CRUD validation schemas', () => {
  it('enforces positive votePrice (>= 1) on createEventSchema and updateEventSchema', () => {
    expect(
      createEventSchema.safeParse({
        slug: 'lkbb-2026',
        name: 'LKBB 2026',
        votingStartAt: '2026-12-10T08:00:00Z',
        votingEndAt: '2026-12-10T18:00:00Z',
        votePrice: 0,
      }).success
    ).toBe(false);

    expect(updateEventSchema.safeParse({ votePrice: 0 }).success).toBe(false);
    expect(updateEventSchema.safeParse({}).success).toBe(false);
    expect(updateEventSchema.safeParse({ votePrice: 2500 }).success).toBe(true);
  });

  it('preserves omitted nullable fields on updateContingentSchema and rejects empty {}', () => {
    expect(updateContingentSchema.safeParse({}).success).toBe(false);

    const partial = updateContingentSchema.parse({ schoolName: 'SMAN 1 Bogor' });
    expect(partial.schoolName).toBe('SMAN 1 Bogor');
    expect(partial.teamName).toBeUndefined();
    expect(partial.originCity).toBeUndefined();
    expect(partial.photoUrl).toBeUndefined();

    const cleared = updateContingentSchema.parse({ teamName: '' });
    expect(cleared.teamName).toBeNull();
    expect(cleared.originCity).toBeUndefined();
  });

  it('validates photoUrl protocol and rejects javascript: or protocol-relative URLs', () => {
    expect(
      createContingentSchema.safeParse({
        eventId: UUID_1,
        division: 'SMP',
        displayNumber: 1,
        schoolName: 'SMPN 1 Bandung',
        photoUrl: 'javascript:alert(1)',
      }).success
    ).toBe(false);

    expect(
      updateContingentSchema.safeParse({ photoUrl: '//evil.com/x.png' }).success
    ).toBe(false);

    expect(
      updateContingentSchema.safeParse({ photoUrl: '/\\evil.com/x.png' }).success
    ).toBe(false);

    expect(
      updateContingentSchema.safeParse({ photoUrl: '/uploads/team.png' }).success
    ).toBe(true);

    expect(
      updateContingentSchema.safeParse({
        photoUrl: 'https://example.supabase.co/storage/v1/object/public/contingent-photos/a.jpg',
      }).success
    ).toBe(true);
  });
});
