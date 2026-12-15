import { z } from 'zod';
import { emailSchema, indianMobileSchema, roleSchema } from './common.js';

export const listUsersQuerySchema = z.object({
  role: roleSchema.optional(),
  status: z.enum(['invited', 'active', 'deactivated']).optional(),
  active: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(100).optional(),
});

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a full name (at least 2 characters).').max(120),
    email: emailSchema,
    phone: indianMobileSchema,
    role: roleSchema,
    squadIds: z.array(z.string().trim().min(1)).max(20).default([]),
  })
  .strict();

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a full name (at least 2 characters).').max(120).optional(),
    phone: indianMobileSchema.optional(),
    role: roleSchema.optional(),
    isActive: z.boolean().optional(),
    squadIds: z.array(z.string().trim().min(1)).max(20).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.role !== undefined ||
      data.isActive !== undefined ||
      data.squadIds !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
