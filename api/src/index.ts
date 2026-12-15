import { Hono } from 'hono';
import type { AppEnv } from './env.js';
import { AppError, errorResponse } from './lib/errors.js';
import { createRequireAuth, type VerifyClerkTokenFn } from './middleware/clerkAuth.js';
import { securityHeaders, verifyOriginOnMutation } from './middleware/security.js';
import { auditRoutes } from './routes/audit.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { createUsersRoutes } from './routes/users.js';
import { createWebhookRoutes, type VerifyWebhookFn } from './routes/webhooks.js';
import { createClerkAdminClient, type ClerkAdminClient } from './services/clerkAdmin.js';

export interface AppDependencies {
  verifyClerkToken?: VerifyClerkTokenFn;
  verifyClerkWebhook?: VerifyWebhookFn;
  clerkAdmin?: ClerkAdminClient;
}

export function createApp(deps: AppDependencies = {}) {
  const app = new Hono<AppEnv>();

  app.use('*', securityHeaders);
  app.use('/api/v1/*', verifyOriginOnMutation);

  app.route('/api/v1', healthRoutes);
  app.route('/api/v1/webhooks', createWebhookRoutes(deps.verifyClerkWebhook));

  const requireAuth = createRequireAuth(deps.verifyClerkToken);
  app.use('/api/v1/auth/*', requireAuth);
  app.use('/api/v1/users', requireAuth);
  app.use('/api/v1/users/*', requireAuth);
  app.use('/api/v1/audit-logs', requireAuth);

  const getClerkAdmin = (env: AppEnv['Bindings']) =>
    deps.clerkAdmin ?? createClerkAdminClient(env.CLERK_SECRET_KEY);

  app.route('/api/v1/auth', authRoutes);
  app.route('/api/v1/users', createUsersRoutes(getClerkAdmin));
  app.route('/api/v1/audit-logs', auditRoutes);

  app.notFound(() => {
    throw new AppError(404, 'NOT_FOUND', 'Endpoint not found.');
  });

  app.onError((err, c) => errorResponse(c, err));

  return app;
}

const app = createApp();
export default app;
