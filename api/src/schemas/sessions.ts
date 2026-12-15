import { z } from 'zod';
import { isoDateSchema } from './common.js';
import { timeSchema } from './structure.js';

export const attendanceStatusSchema = z.enum(['present', 'late', 'absent', 'excused']);

export const listSessionsQuerySchema = z.object({
  date: isoDateSchema.optional(),
  locationId: z.string().trim().min(1).optional(),
  batchId: z.string().trim().min(1).optional(),
});

export const createSessionSchema = z
  .object({
    date: isoDateSchema,
    squadId: z.string().trim().min(1),
    batchId: z.string().trim().min(1),
    locationId: z.string().trim().min(1),
    coachId: z.string().trim().min(1),
    startTime: timeSchema,
    endTime: timeSchema,
  })
  .strict()
  .refine((d) => d.endTime > d.startTime, {
    message: 'End time must be after start time.',
    path: ['endTime'],
  });

export const generateSessionsSchema = z
  .object({
    fromDate: isoDateSchema,
    toDate: isoDateSchema,
  })
  .strict()
  .refine((d) => d.toDate >= d.fromDate, {
    message: 'End date must be on or after start date.',
    path: ['toDate'],
  })
  .refine((d) => {
    const start = new Date(`${d.fromDate}T00:00:00Z`).getTime();
    const end = new Date(`${d.toDate}T00:00:00Z`).getTime();
    const days = Math.round((end - start) / 86_400_000) + 1;
    return days <= 31;
  }, {
    message: 'Generate schedule for at most 31 days at a time.',
    path: ['toDate'],
  });

export const saveAttendanceSchema = z
  .object({
    attendance: z.record(z.string().min(1), attendanceStatusSchema),
    notes: z.record(z.string().min(1), z.string().trim().max(300)).optional(),
  })
  .strict();

export const cancelSessionSchema = z
  .object({
    reason: z.string().trim().min(3, 'Enter a short cancellation reason.').max(300),
  })
  .strict();

export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;
export type ListSessionsQuery = z.infer<typeof listSessionsQuerySchema>;
export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type GenerateSessionsInput = z.infer<typeof generateSessionsSchema>;
export type SaveAttendanceInput = z.infer<typeof saveAttendanceSchema>;
export type CancelSessionInput = z.infer<typeof cancelSessionSchema>;
