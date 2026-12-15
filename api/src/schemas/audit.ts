import { z } from 'zod';

export const listAuditLogsQuerySchema = z.object({
  category: z
    .enum(['attendance', 'player', 'enquiry', 'fee', 'form', 'session', 'tournament', 'auth', 'settings'])
    .optional(),
  entityType: z.string().trim().min(1).max(60).optional(),
  entityId: z.string().trim().min(1).max(80).optional(),
  actorUserId: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});
