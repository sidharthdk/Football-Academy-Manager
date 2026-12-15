import { z } from 'zod';
import { indianMobileSchema, isoDateSchema } from './common.js';
import { timeSchema } from './structure.js';

export const tournamentEntryStatusSchema = z.enum(['confirmed', 'pending-confirmation', 'registration-open']);
export const tournamentMatchStatusSchema = z.enum(['scheduled', 'completed', 'postponed', 'cancelled']);
export const participantAvailabilitySchema = z.enum(['invited', 'confirmed', 'declined']);

const optionalMobileSchema = z
  .union([z.literal(''), indianMobileSchema])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

const optionalUrlSchema = z
  .union([z.literal(''), z.string().trim().url('Enter a valid URL.')])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

export const createTournamentSchema = z
  .object({
    name: z.string().trim().min(3, 'Enter the tournament name.').max(160),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    venue: z.string().trim().min(3, 'Enter the tournament venue.').max(200),
    venueAddress: z.string().trim().max(300).optional(),
    venueMapUrl: optionalUrlSchema,
    defaultReportingTime: timeSchema.optional(),
    kitRequirements: z.string().trim().max(300).optional(),
    organizerName: z.string().trim().max(120).optional(),
    organizerPhone: optionalMobileSchema,
    coordinatorUserId: z.string().trim().min(1).optional(),
    emergencyContactPhone: optionalMobileSchema,
    entryStatus: tournamentEntryStatusSchema.default('registration-open'),
    notes: z.string().trim().max(500).optional(),
    squadIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one squad.').max(12),
  })
  .strict()
  .refine((d) => d.endDate >= d.startDate, {
    message: 'End date must be on or after start date.',
    path: ['endDate'],
  });

export const updateTournamentSchema = z
  .object({
    name: z.string().trim().min(3).max(160).optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    venue: z.string().trim().min(3).max(200).optional(),
    venueAddress: z.string().trim().max(300).nullable().optional(),
    venueMapUrl: z.union([z.null(), z.string().trim().url()]).optional(),
    defaultReportingTime: z.union([z.null(), timeSchema]).optional(),
    kitRequirements: z.string().trim().max(300).nullable().optional(),
    organizerName: z.string().trim().max(120).nullable().optional(),
    organizerPhone: z.union([z.null(), indianMobileSchema]).optional(),
    coordinatorUserId: z.string().trim().min(1).nullable().optional(),
    emergencyContactPhone: z.union([z.null(), indianMobileSchema]).optional(),
    entryStatus: tournamentEntryStatusSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const createTournamentMatchSchema = z
  .object({
    squadId: z.string().trim().min(1),
    matchDate: isoDateSchema,
    reportingTime: timeSchema,
    kickoffTime: timeSchema,
    opponentName: z.string().trim().min(2, 'Enter opponent team name.').max(140),
    pitchName: z.string().trim().max(80).optional(),
    matchFormat: z.string().trim().max(40).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine((d) => d.kickoffTime >= d.reportingTime, {
    message: 'Kickoff time must be on or after reporting time.',
    path: ['kickoffTime'],
  });

export const updateTournamentMatchSchema = z
  .object({
    matchDate: isoDateSchema.optional(),
    reportingTime: timeSchema.optional(),
    kickoffTime: timeSchema.optional(),
    opponentName: z.string().trim().min(2).max(140).optional(),
    pitchName: z.string().trim().max(80).nullable().optional(),
    matchFormat: z.string().trim().max(40).nullable().optional(),
    status: tournamentMatchStatusSchema.optional(),
    resultSummary: z.string().trim().max(160).nullable().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export const upsertTournamentParticipantsSchema = z
  .object({
    squadId: z.string().trim().min(1),
    entries: z
      .array(
        z.object({
          studentId: z.string().trim().min(1),
          availability: participantAvailabilitySchema,
          kitConfirmed: z.boolean(),
        }),
      )
      .min(1)
      .max(60),
  })
  .strict();

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;
export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;
export type CreateTournamentMatchInput = z.infer<typeof createTournamentMatchSchema>;
export type UpdateTournamentMatchInput = z.infer<typeof updateTournamentMatchSchema>;
export type UpsertTournamentParticipantsInput = z.infer<typeof upsertTournamentParticipantsSchema>;
