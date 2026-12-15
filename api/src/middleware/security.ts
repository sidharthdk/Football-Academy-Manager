import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../env.js';
import { AppError } from '../lib/errors.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  const requestId = c.req.header('x-request-id') || `req_${crypto.randomUUID().slice(0, 12)}`;
  c.set('requestId', requestId);

  await next();

  c.header('X-Request-Id', requestId);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Cache-Control', 'no-store');
};

/**
 * Verifies Origin header on state-changing authenticated browser requests
 * (webhook endpoints are exempted because Svix calls server-to-server).
 */
export const verifyOriginOnMutation: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (MUTATING_METHODS.has(c.req.method) && !c.req.path.startsWith('/api/v1/webhooks/')) {
    const origin = c.req.header('origin');
    const allowed = c.env.FRONTEND_ORIGIN;
    if (origin && allowed && origin !== allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Origin not allowed.');
    }
  }
  await next();
};
