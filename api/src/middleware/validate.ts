import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppEnv } from '../env.js';
import { AppError } from '../lib/errors.js';

export async function parseJsonBody<T>(c: Context<AppEnv>, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be valid JSON.');
  }
  return schema.parse(raw);
}

export function parseQuery<T>(c: Context<AppEnv>, schema: z.ZodType<T>): T {
  return schema.parse(c.req.query());
}
