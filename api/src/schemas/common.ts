import { z } from 'zod';
import { isValidISODate } from '../lib/dates.js';

export function normalizeIndianMobile(raw: string): string {
  return raw.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
}

export const indianMobileSchema = z
  .string()
  .trim()
  .transform(normalizeIndianMobile)
  .refine((v) => /^[6-9]\d{9}$/.test(v), {
    message: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).',
  });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email({ message: 'Enter a valid email address.' });

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidISODate, { message: 'Enter a valid date in YYYY-MM-DD format.' });

export const roleSchema = z.enum(['admin', 'coach']);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
