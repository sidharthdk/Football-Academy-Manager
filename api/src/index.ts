import { Hono } from 'hono';
import type { AppEnv } from './env.js';
import { AppError, errorResponse } from './lib/errors.js';
import { createRequireAuth, type VerifyClerkTokenFn } from './middleware/clerkAuth.js';
import { securityHeaders, verifyOriginOnMutation } from './middleware/security.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { createWebhookRoutes, type VerifyWebhookFn } from './routes/webhooks.js';

export interface AppDependencies {
  verifyClerkToken?: VerifyClerkTokenFn;
  verifyClerkWebhook?: VerifyWebhookFn;
}

export function createApp(deps: AppDependencies = {}) {
  const app = new Hono<AppEnv>();

  app.use('*', securityHeaders);
  app.use('/api/v1/*', verifyOriginOnMutation);

  app.route('/api/v1', healthRoutes);
  app.route('/api/v1/webhooks', createWebhookRoutes(deps.verifyClerkWebhook));

  const requireAuth = createRequireAuth(deps.verifyClerkToken);
  app.use('/api/v1/auth/*', requireAuth);
  app.route('/api/v1/auth', authRoutes);

  app.notFound(() => {
    throw new AppError(404, 'NOT_FOUND', 'Endpoint not found.');
  });

  app.onError((err, c) => errorResponse(c, err));

  return app;
}

const app = createApp();
export default app;
