import { z } from 'zod';
import { isoDateSchema, paginationSchema } from './common.js';

export const feeChargeStatusSchema = z.enum(['unpaid', 'partial', 'paid', 'waived']);
export const paymentMethodSchema = z.enum(['upi', 'cash', 'card', 'bank_transfer']);
export const followupChannelSchema = z.enum(['phone', 'whatsapp', 'email', 'in-person']);

export const listFeeChargesQuerySchema = paginationSchema.extend({
  status: feeChargeStatusSchema.optional(),
  overdue: z.enum(['true', 'false']).optional(),
  studentId: z.string().trim().min(1).optional(),
  squadId: z.string().trim().min(1).optional(),
  q: z.string().trim().max(100).optional(),
});

export const createFeeChargeSchema = z
  .object({
    studentId: z.string().trim().min(1),
    categoryId: z.string().trim().min(1),
    periodLabel: z.string().trim().min(2, 'Enter a fee period label.').max(80),
    amountPaise: z.number().int().positive('Amount must be greater than zero.'),
    discountPaise: z.number().int().min(0).default(0),
    dueDate: isoDateSchema,
    notes: z.string().trim().max(400).optional(),
  })
  .strict()
  .refine((d) => d.discountPaise <= d.amountPaise, {
    message: 'Discount cannot exceed fee amount.',
    path: ['discountPaise'],
  });

export const recordPaymentSchema = z
  .object({
    amountPaise: z.number().int().positive('Payment amount must be greater than zero.'),
    paymentDate: isoDateSchema,
    paymentMethod: paymentMethodSchema,
    referenceCode: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(400).optional(),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  })
  .strict();

export const voidPaymentSchema = z
  .object({
    reason: z.string().trim().min(3, 'Enter a clear void reason (at least 3 characters).').max(300),
  })
  .strict();

export const createFollowupSchema = z
  .object({
    channel: followupChannelSchema,
    outcome: z.string().trim().min(2, 'Enter a short outcome note.').max(300),
    nextFollowupDate: isoDateSchema.optional(),
  })
  .strict();

export const waiveFeeChargeSchema = z
  .object({
    reason: z.string().trim().min(3, 'Enter a reason to waive this fee charge.').max(300),
  })
  .strict();

export type ListFeeChargesQuery = z.infer<typeof listFeeChargesQuerySchema>;
export type CreateFeeChargeInput = z.infer<typeof createFeeChargeSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type CreateFollowupInput = z.infer<typeof createFollowupSchema>;
