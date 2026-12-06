import { z } from 'zod';

const optionalTrimmedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));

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
    .record(z.string().uuid(), z.number().int().min(0))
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
