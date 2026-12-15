import { z } from 'zod';
import { paginationSchema } from './common.js';

export const messageChannelSchema = z.enum(['whatsapp', 'sms', 'email']);

export const createMessageTemplateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[a-z0-9_]+$/, 'Use lowercase letters, numbers, and underscores only.'),
    title: z.string().trim().min(2).max(120),
    channel: messageChannelSchema,
    bodyTemplate: z.string().trim().min(5).max(1000),
    allowedRoles: z.enum(['admin', 'both']).default('both'),
  })
  .strict();

export const listMessageLogsQuerySchema = paginationSchema.extend({
  squadId: z.string().trim().min(1).optional(),
  channel: messageChannelSchema.optional(),
});

export const sendCommunicationSchema = z
  .object({
    channel: messageChannelSchema,
    templateId: z.string().trim().min(1).optional(),
    squadId: z.string().trim().min(1).optional(),
    studentId: z.string().trim().min(1).optional(),
    body: z.string().trim().min(3, 'Enter a message to send.').max(1000),
  })
  .strict()
  .refine((d) => Boolean(d.squadId || d.studentId), {
    message: 'Select a target squad or player.',
    path: ['squadId'],
  });

export type CreateMessageTemplateInput = z.infer<typeof createMessageTemplateSchema>;
export type ListMessageLogsQuery = z.infer<typeof listMessageLogsQuerySchema>;
export type SendCommunicationInput = z.infer<typeof sendCommunicationSchema>;
