import { z } from 'zod';
import { indianMobileSchema, paginationSchema } from './common.js';
import { relationSchema } from './students.js';

export const formTypeSchema = z.enum(['registration', 'medical-consent', 'photo-consent', 'travel-consent']);
export const consentStatusSchema = z.enum(['pending', 'granted', 'declined', 'withdrawn', 'expired']);

export const listConsentsQuerySchema = paginationSchema.extend({
  status: consentStatusSchema.optional(),
  formType: formTypeSchema.optional(),
  studentId: z.string().trim().min(1).optional(),
  q: z.string().trim().max(100).optional(),
});

export const createConsentRequestSchema = z
  .object({
    studentId: z.string().trim().min(1),
    guardianId: z.string().trim().min(1).optional(),
    templateId: z.string().trim().min(1),
    expiresInDays: z.number().int().min(1).max(60).default(14),
  })
  .strict();

export const withdrawConsentSchema = z
  .object({
    reason: z.string().trim().min(3, 'Enter a withdrawal reason (at least 3 characters).').max(300),
  })
  .strict();

export const submitPublicConsentSchema = z
  .object({
    decision: z.enum(['granted', 'declined']),
    explicitChoices: z.record(z.string().min(1), z.boolean()),
    signerName: z.string().trim().min(2, 'Enter the parent or guardian full name.').max(120),
    guardianRelation: relationSchema,
    signerPhone: indianMobileSchema,
  })
  .strict();

export type ListConsentsQuery = z.infer<typeof listConsentsQuerySchema>;
export type CreateConsentRequestInput = z.infer<typeof createConsentRequestSchema>;
export type SubmitPublicConsentInput = z.infer<typeof submitPublicConsentSchema>;
