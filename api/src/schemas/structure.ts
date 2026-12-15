import { z } from 'zod';
import { AGE_GROUPS } from '../lib/ageGroup.js';

export const weekdaySchema = z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
export type Weekday = z.infer<typeof weekdaySchema>;

export const ageGroupSchema = z.enum(AGE_GROUPS);

export const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter time in HH:mm 24-hour format.');

export const createLocationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    area: z.string().trim().min(2).max(120),
    address: z.string().trim().max(300).optional(),
  })
  .strict();

export const updateLocationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    area: z.string().trim().min(2).max(120).optional(),
    address: z.string().trim().max(300).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) => d.name !== undefined || d.area !== undefined || d.address !== undefined || d.isActive !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const createBatchSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    locationId: z.string().trim().min(1),
    days: z.array(weekdaySchema).min(1, 'Select at least one training day.').max(7),
    startTime: timeSchema,
    endTime: timeSchema,
  })
  .strict()
  .refine((d) => d.endTime > d.startTime, {
    message: 'End time must be after start time.',
    path: ['endTime'],
  });

export const updateBatchSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    locationId: z.string().trim().min(1).optional(),
    days: z.array(weekdaySchema).min(1).max(7).optional(),
    startTime: timeSchema.optional(),
    endTime: timeSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.name !== undefined ||
      d.locationId !== undefined ||
      d.days !== undefined ||
      d.startTime !== undefined ||
      d.endTime !== undefined ||
      d.isActive !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const createSquadSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    ageGroup: ageGroupSchema,
    defaultBatchId: z.string().trim().min(1),
    leadCoachId: z.string().trim().min(1).optional(),
  })
  .strict();

export const updateSquadSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    ageGroup: ageGroupSchema.optional(),
    defaultBatchId: z.string().trim().min(1).optional(),
    leadCoachId: z.string().trim().min(1).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.name !== undefined ||
      d.ageGroup !== undefined ||
      d.defaultBatchId !== undefined ||
      d.leadCoachId !== undefined ||
      d.isActive !== undefined,
    { message: 'Provide at least one field to update.' },
  );
