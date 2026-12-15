import { z } from 'zod';
import { emailSchema, indianMobileSchema, isoDateSchema, paginationSchema } from './common.js';
import { ageGroupSchema } from './structure.js';

export const playerStatusSchema = z.enum(['active', 'trial', 'on-hold', 'inactive']);
export const registrationStatusSchema = z.enum(['complete', 'documents-pending', 'consent-pending', 'fee-pending']);
export const positionSchema = z.enum(['Goalkeeper', 'Defender', 'Midfielder', 'Forward']);
export const relationSchema = z.enum(['Father', 'Mother', 'Guardian']);
export const bloodGroupSchema = z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);

const optionalEmailSchema = z
  .union([z.literal(''), emailSchema])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

const optionalMobileSchema = z
  .union([z.literal(''), indianMobileSchema])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

export const listStudentsQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  ageGroup: ageGroupSchema.optional(),
  squadId: z.string().trim().min(1).optional(),
  batchId: z.string().trim().min(1).optional(),
  status: playerStatusSchema.optional(),
});

export const inlineGuardianSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter guardian name.').max(120),
    relation: relationSchema,
    phone: indianMobileSchema,
    alternatePhone: optionalMobileSchema,
    email: optionalEmailSchema,
  })
  .strict();

export const createStudentSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Enter first name.').max(80),
    lastName: z.string().trim().min(1, 'Enter last name.').max(80),
    dateOfBirth: isoDateSchema,
    squadId: z.string().trim().min(1),
    batchId: z.string().trim().min(1),
    preferredPosition: positionSchema.optional(),
    guardian: inlineGuardianSchema.optional(),
    existingGuardianId: z.string().trim().min(1).optional(),
    existingGuardianRelation: relationSchema.optional(),
  })
  .strict()
  .refine(
    (d) =>
      (d.guardian !== undefined && d.existingGuardianId === undefined) ||
      (d.guardian === undefined && d.existingGuardianId !== undefined && d.existingGuardianRelation !== undefined),
    {
      message: 'Provide either a new guardian object or existingGuardianId with existingGuardianRelation.',
    },
  );

export const updateStudentSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    dateOfBirth: isoDateSchema.optional(),
    status: playerStatusSchema.optional(),
    registrationStatus: registrationStatusSchema.optional(),
    preferredPosition: positionSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.firstName !== undefined ||
      d.lastName !== undefined ||
      d.dateOfBirth !== undefined ||
      d.status !== undefined ||
      d.registrationStatus !== undefined ||
      d.preferredPosition !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const transferEnrollmentSchema = z
  .object({
    squadId: z.string().trim().min(1),
    batchId: z.string().trim().min(1),
    effectiveFrom: isoDateSchema,
    changeReason: z.string().trim().max(240).optional(),
  })
  .strict();

export const medicalProfileSchema = z
  .object({
    bloodGroup: bloodGroupSchema.nullable().optional(),
    allergies: z.string().trim().max(500).nullable().optional(),
    medicalConditions: z.string().trim().max(500).nullable().optional(),
    medications: z.string().trim().max(500).nullable().optional(),
    emergencyContactName: z.string().trim().min(2).max(120).nullable().optional(),
    emergencyContactRelation: z.string().trim().min(2).max(60).nullable().optional(),
    emergencyContactPhone: z.union([z.null(), indianMobileSchema]).optional(),
  })
  .strict();

export const linkGuardianSchema = z.union([
  z
    .object({
      existingGuardianId: z.string().trim().min(1),
      relation: relationSchema,
      isPrimary: z.boolean().default(false),
      canPickup: z.boolean().default(true),
    })
    .strict(),
  z
    .object({
      name: z.string().trim().min(2).max(120),
      phone: indianMobileSchema,
      alternatePhone: optionalMobileSchema,
      email: optionalEmailSchema,
      relation: relationSchema,
      isPrimary: z.boolean().default(false),
      canPickup: z.boolean().default(true),
    })
    .strict(),
]);

export const updateGuardianSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: indianMobileSchema.optional(),
    alternatePhone: z.union([z.null(), indianMobileSchema]).optional(),
    email: z.union([z.null(), emailSchema]).optional(),
    whatsappOptIn: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.name !== undefined ||
      d.phone !== undefined ||
      d.alternatePhone !== undefined ||
      d.email !== undefined ||
      d.whatsappOptIn !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const listGuardiansQuerySchema = z.object({
  phone: z.string().trim().max(20).optional(),
  q: z.string().trim().max(100).optional(),
  studentId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListStudentsQuery = z.infer<typeof listStudentsQuerySchema>;
export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type TransferEnrollmentInput = z.infer<typeof transferEnrollmentSchema>;
export type MedicalProfileInput = z.infer<typeof medicalProfileSchema>;
export type LinkGuardianInput = z.infer<typeof linkGuardianSchema>;
export type UpdateGuardianInput = z.infer<typeof updateGuardianSchema>;
export type ListGuardiansQuery = z.infer<typeof listGuardiansQuerySchema>;
