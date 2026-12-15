import { z } from 'zod';
import { isoDateSchema, paginationSchema } from './common.js';

const scoreSchema = z.number().int().min(1).max(5);

export const listAssessmentsQuerySchema = paginationSchema.extend({
  squadId: z.string().trim().min(1).optional(),
  studentId: z.string().trim().min(1).optional(),
  termLabel: z.string().trim().max(80).optional(),
});

export const createAssessmentSchema = z
  .object({
    studentId: z.string().trim().min(1),
    termLabel: z.string().trim().min(2, 'Enter a term label (e.g. Term 2 · 2026).').max(80),
    assessedOn: isoDateSchema,
    technicalScore: scoreSchema.optional(),
    tacticalScore: scoreSchema.optional(),
    physicalScore: scoreSchema.optional(),
    attitudeScore: scoreSchema.optional(),
    strengths: z.string().trim().max(500).optional(),
    areasToImprove: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateAssessmentSchema = z
  .object({
    termLabel: z.string().trim().min(2).max(80).optional(),
    assessedOn: isoDateSchema.optional(),
    technicalScore: scoreSchema.nullable().optional(),
    tacticalScore: scoreSchema.nullable().optional(),
    physicalScore: scoreSchema.nullable().optional(),
    attitudeScore: scoreSchema.nullable().optional(),
    strengths: z.string().trim().max(500).nullable().optional(),
    areasToImprove: z.string().trim().max(500).nullable().optional(),
    shareWithGuardian: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.termLabel !== undefined ||
      d.assessedOn !== undefined ||
      d.technicalScore !== undefined ||
      d.tacticalScore !== undefined ||
      d.physicalScore !== undefined ||
      d.attitudeScore !== undefined ||
      d.strengths !== undefined ||
      d.areasToImprove !== undefined ||
      d.shareWithGuardian !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export type ListAssessmentsQuery = z.infer<typeof listAssessmentsQuerySchema>;
export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;
export type UpdateAssessmentInput = z.infer<typeof updateAssessmentSchema>;
