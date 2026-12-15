import { z } from 'zod';
import { emailSchema, indianMobileSchema, isoDateSchema, paginationSchema } from './common.js';
import { ageGroupSchema, timeSchema } from './structure.js';
import { positionSchema, relationSchema } from './students.js';

export const enquiryStatusSchema = z.enum(['new', 'contacted', 'trial-booked', 'converted', 'closed']);
export const enquirySourceSchema = z.enum(['Website', 'Walk-in', 'Referral', 'Instagram', 'Phone']);
export const trialStatusSchema = z.enum(['confirmed', 'unconfirmed', 'attended', 'missed']);

const optionalEmailSchema = z
  .union([z.literal(''), emailSchema])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

export const listEnquiriesQuerySchema = paginationSchema.extend({
  status: enquiryStatusSchema.optional(),
  ageGroup: ageGroupSchema.optional(),
  overdue: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(100).optional(),
});

export const createEnquirySchema = z
  .object({
    childName: z.string().trim().min(2, 'Enter the child’s name.').max(120),
    guardianName: z.string().trim().min(2, 'Enter the parent or guardian name.').max(120),
    phone: indianMobileSchema,
    email: optionalEmailSchema,
    ageGroup: ageGroupSchema,
    source: enquirySourceSchema,
    followUpDue: isoDateSchema,
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateEnquirySchema = z
  .object({
    status: enquiryStatusSchema.optional(),
    followUpDue: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    assignedUserId: z.string().trim().min(1).nullable().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.status !== undefined ||
      d.followUpDue !== undefined ||
      d.notes !== undefined ||
      d.assignedUserId !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const convertEnquirySchema = z
  .object({
    firstName: z.string().trim().min(1, 'Enter first name.').max(80),
    lastName: z.string().trim().min(1, 'Enter last name.').max(80),
    dateOfBirth: isoDateSchema,
    squadId: z.string().trim().min(1),
    batchId: z.string().trim().min(1),
    guardianRelation: relationSchema,
    preferredPosition: positionSchema.optional(),
  })
  .strict();

export const listTrialsQuerySchema = z.object({
  date: isoDateSchema.optional(),
  status: trialStatusSchema.optional(),
  locationId: z.string().trim().min(1).optional(),
  enquiryId: z.string().trim().min(1).optional(),
});

export const createTrialSchema = z
  .object({
    enquiryId: z.string().trim().min(1),
    locationId: z.string().trim().min(1),
    squadId: z.string().trim().min(1).optional(),
    date: isoDateSchema,
    time: timeSchema,
  })
  .strict();

export const updateTrialSchema = z
  .object({
    status: trialStatusSchema.optional(),
    date: isoDateSchema.optional(),
    time: timeSchema.optional(),
    locationId: z.string().trim().min(1).optional(),
    squadId: z.string().trim().min(1).nullable().optional(),
    coachFeedback: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.status !== undefined ||
      d.date !== undefined ||
      d.time !== undefined ||
      d.locationId !== undefined ||
      d.squadId !== undefined ||
      d.coachFeedback !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export type ListEnquiriesQuery = z.infer<typeof listEnquiriesQuerySchema>;
export type CreateEnquiryInput = z.infer<typeof createEnquirySchema>;
export type UpdateEnquiryInput = z.infer<typeof updateEnquirySchema>;
export type ConvertEnquiryInput = z.infer<typeof convertEnquirySchema>;
export type ListTrialsQuery = z.infer<typeof listTrialsQuerySchema>;
export type CreateTrialInput = z.infer<typeof createTrialSchema>;
export type UpdateTrialInput = z.infer<typeof updateTrialSchema>;
