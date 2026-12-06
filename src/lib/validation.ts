import { z } from 'zod';

const optionalTrimmedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));

const patchNullableTrimmedText = (maxLength: number) =>
  z
    .union([z.string().trim().max(maxLength), z.null()])
    .optional()
    .transform((value) => {
      if (value === undefined) {
        return undefined;
      }
      if (value === null || value.length === 0) {
        return null;
      }
      return value;
    });

export function isSafePhotoUrl(value: string): boolean {
  if (value.startsWith('/')) {
    return (
      !value.startsWith('//') &&
      !value.startsWith('/\\') &&
      !/\s/.test(value)
    );
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const freeVoteSchema = z.object({
  eventId: z.string().uuid(),
  voteCategoryId: z.string().uuid(),
  contingentId: z.string().uuid(),
  deviceFingerprint: optionalTrimmedText(255),
});

export const createQrisSchema = z.object({
  eventId: z.string().uuid(),
  voteCategoryId: z.string().uuid(),
  contingentId: z.string().uuid(),
  voteQuantity: z.number().int().min(1).max(100),
  voterName: optionalTrimmedText(80),
  supportMessage: optionalTrimmedText(200),
});

export const saveJurySlotSchema = z.object({
  eventId: z.string().uuid(),
  contingentId: z.string().uuid(),
  jurySlot: z.number().int().min(1).max(10),
  scores: z
    .record(z.string().uuid(), z.number().int().min(0).max(1_000_000))
    .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one category score is required',
    }),
  notes: optionalTrimmedText(1000),
  expectedUpdatedAt: z.string().datetime({ offset: true }).optional().nullable(),
  forceOverwrite: z.boolean().optional().default(false),
});

export type FreeVoteInput = z.infer<typeof freeVoteSchema>;
export type CreateQrisInput = z.infer<typeof createQrisSchema>;
export type SaveJurySlotInput = z.infer<typeof saveJurySlotSchema>;

export const uuidSchema = z.string().uuid();
export const divisionSchema = z.enum(['SMP', 'SMA']);

export const DEFAULT_JURY_CATEGORIES = [
  { name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
  { name: 'Variasi & Formasi', min_score: 0, max_score: 100, sort_order: 2 },
  { name: 'Danton', min_score: 0, max_score: 100, sort_order: 3 },
  { name: 'Kostum & Make-up', min_score: 0, max_score: 100, sort_order: 4 },
] as const;

export const MAX_UPLOAD_SIZE_BYTES = 2 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const juryCategoryInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(100),
    minScore: z.number().int().min(0).optional().default(0),
    maxScore: z.number().int().min(0).optional().default(100),
    sortOrder: z.number().int().min(0).optional().default(0),
  })
  .refine((value) => value.maxScore >= value.minScore, {
    message: 'maxScore must be greater than or equal to minScore',
    path: ['maxScore'],
  });

export const voteCategoryInputSchema = z.object({
  id: z.string().uuid().optional(),
  division: divisionSchema,
  name: z.string().trim().min(1).max(100),
  sortOrder: z.number().int().min(0).optional().default(0),
});

export const createEventSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens'),
    name: z.string().trim().min(2).max(150),
    isActive: z.boolean().optional().default(true),
    votingStartAt: z.string().datetime({ offset: true }),
    votingEndAt: z.string().datetime({ offset: true }),
    isFrozen: z.boolean().optional().default(false),
    votePrice: z.number().int().min(1).optional().default(2000),
    freeVoteEnabled: z.boolean().optional().default(true),
    paidVoteEnabled: z.boolean().optional().default(true),
    juryCount: z.number().int().min(1).max(10).optional().default(4),
    jurySlotLabels: z.array(z.string().trim().min(1).max(50)).min(1).max(10).optional(),
    isJuryLocked: z.boolean().optional().default(false),
    juryCategories: z.array(juryCategoryInputSchema).optional(),
    voteCategories: z.array(voteCategoryInputSchema).optional(),
  })
  .refine(
    (value) => Date.parse(value.votingEndAt) > Date.parse(value.votingStartAt),
    {
      message: 'votingEndAt must be strictly after votingStartAt',
      path: ['votingEndAt'],
    }
  )
  .refine(
    (value) => !value.jurySlotLabels || value.jurySlotLabels.length === value.juryCount,
    {
      message: 'jurySlotLabels length must match juryCount',
      path: ['jurySlotLabels'],
    }
  );

export const updateEventSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
      .optional(),
    name: z.string().trim().min(2).max(150).optional(),
    isActive: z.boolean().optional(),
    votingStartAt: z.string().datetime({ offset: true }).optional(),
    votingEndAt: z.string().datetime({ offset: true }).optional(),
    isFrozen: z.boolean().optional(),
    votePrice: z.number().int().min(1).optional(),
    freeVoteEnabled: z.boolean().optional(),
    paidVoteEnabled: z.boolean().optional(),
    juryCount: z.number().int().min(1).max(10).optional(),
    jurySlotLabels: z.array(z.string().trim().min(1).max(50)).min(1).max(10).optional(),
    isJuryLocked: z.boolean().optional(),
    juryCategories: z.array(juryCategoryInputSchema).min(1).optional(),
    voteCategories: z.array(voteCategoryInputSchema).optional(),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: 'At least one field must be provided for update',
  })
  .refine(
    (value) => {
      if (value.votingStartAt && value.votingEndAt) {
        return Date.parse(value.votingEndAt) > Date.parse(value.votingStartAt);
      }
      return true;
    },
    {
      message: 'votingEndAt must be strictly after votingStartAt',
      path: ['votingEndAt'],
    }
  )
  .refine(
    (value) => {
      if (value.juryCount !== undefined && value.jurySlotLabels !== undefined) {
        return value.jurySlotLabels.length === value.juryCount;
      }
      return true;
    },
    {
      message: 'jurySlotLabels length must match juryCount',
      path: ['jurySlotLabels'],
    }
  );

export const createContingentSchema = z.object({
  eventId: z.string().uuid(),
  division: divisionSchema,
  displayNumber: z.number().int().min(1),
  schoolName: z.string().trim().min(1).max(150),
  teamName: optionalTrimmedText(150),
  originCity: optionalTrimmedText(100),
  photoUrl: optionalTrimmedText(2048).refine(
    (value) => value === null || isSafePhotoUrl(value),
    {
      message: 'photoUrl must be a valid http(s) URL or relative path starting with /',
    }
  ),
});

export const updateContingentSchema = z
  .object({
    division: divisionSchema.optional(),
    displayNumber: z.number().int().min(1).optional(),
    schoolName: z.string().trim().min(1).max(150).optional(),
    teamName: patchNullableTrimmedText(150),
    originCity: patchNullableTrimmedText(100),
    photoUrl: patchNullableTrimmedText(2048).refine(
      (value) => value === undefined || value === null || isSafePhotoUrl(value),
      {
        message: 'photoUrl must be a valid http(s) URL or relative path starting with /',
      }
    ),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: 'At least one field must be provided for update',
  });

export const createPenaltySchema = z.object({
  eventId: z.string().uuid(),
  contingentId: z.string().uuid(),
  reason: z.string().trim().min(1).max(200),
  points: z.number().int().min(1).max(10000),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type CreateContingentInput = z.infer<typeof createContingentSchema>;
export type UpdateContingentInput = z.infer<typeof updateContingentSchema>;
export type CreatePenaltyInput = z.infer<typeof createPenaltySchema>;

export interface DetectedImageType {
  mimeType: AllowedImageMimeType;
  ext: 'jpg' | 'png' | 'webp';
}

/**
 * Inspects file magic bytes and verifies they match the declared MIME type.
 */
export function validateImageUploadBytes(
  declaredMimeType: string,
  bytes: Uint8Array
): { ok: true; detected: DetectedImageType } | { ok: false; error: string } {
  if (
    !ALLOWED_IMAGE_MIME_TYPES.includes(declaredMimeType as AllowedImageMimeType)
  ) {
    return {
      ok: false,
      error: 'Unsupported image MIME type. Allowed: image/jpeg, image/png, image/webp',
    };
  }

  let detected: DetectedImageType | null = null;

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    detected = { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47
  else if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    detected = { mimeType: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detected = { mimeType: 'image/webp', ext: 'webp' };
  }

  if (!detected || detected.mimeType !== declaredMimeType) {
    return {
      ok: false,
      error: 'File contents do not match declared image MIME type',
    };
  }

  return { ok: true, detected };
}
