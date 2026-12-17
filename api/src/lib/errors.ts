import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ZodError } from 'zod';
import type { AppEnv } from '../env.js';

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'ACCOUNT_NOT_PROVISIONED'
  | 'ACCOUNT_DEACTIVATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION_ERROR'
  | 'BUSINESS_RULE_VIOLATION'
  | 'WEBHOOK_INVALID'
  | 'WEBHOOK_NOT_CONFIGURED'
  | 'DEMO_AUTH_DISABLED'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  constructor(
    public readonly status: ContentfulStatusCode,
    public readonly code: ErrorCode,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorResponse(c: Context<AppEnv>, err: unknown): Response {
  const requestId = c.get('requestId') ?? 'unknown';

  if (err instanceof AppError) {
    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.fields ? { fields: err.fields } : {}),
          requestId,
        },
      },
      err.status,
    );
  }

  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_root';
      fields[key] = issue.message;
    }
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR' as const,
          message: 'Please check the submitted fields.',
          fields,
          requestId,
        },
      },
      400,
    );
  }

  console.error('Unhandled API error', { requestId, error: err instanceof Error ? err.message : String(err) });
  return c.json(
    {
      error: {
        code: 'INTERNAL_ERROR' as const,
        message: 'An unexpected error occurred.',
        requestId,
      },
    },
    500,
  );
}
