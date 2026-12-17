import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './env.js';
import { isStagingDemoAuthEnabled } from './lib/demoAuth.js';
import { AppError, errorResponse } from './lib/errors.js';
import { createRequireAuth, type VerifyClerkTokenFn } from './middleware/clerkAuth.js';
import { securityHeaders, verifyOriginOnMutation } from './middleware/security.js';
import { assessmentsRoutes } from './routes/assessments.js';
import { auditRoutes } from './routes/audit.js';
import { authRoutes } from './routes/auth.js';
import { communicationsRoutes } from './routes/communications.js';
import { consentsRoutes, publicConsentsRoutes } from './routes/consents.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { demoAuthRoutes } from './routes/demoAuth.js';
import { enquiriesRoutes, trialsRoutes } from './routes/enquiries.js';
import { feesRoutes } from './routes/fees.js';
import { guardiansRoutes } from './routes/guardians.js';
import { healthRoutes } from './routes/health.js';
import { sessionsRoutes } from './routes/sessions.js';
import { batchesRoutes, locationsRoutes, referenceRoutes, squadsRoutes } from './routes/structure.js';
import { studentsRoutes } from './routes/students.js';
import { tournamentsRoutes } from './routes/tournaments.js';
import { createUsersRoutes } from './routes/users.js';
import { createWebhookRoutes, type VerifyWebhookFn } from './routes/webhooks.js';
import {
  createClerkAdminClient,
  createDemoNoopClerkAdminClient,
  type ClerkAdminClient,
} from './services/clerkAdmin.js';

export interface AppDependencies {
  verifyClerkToken?: VerifyClerkTokenFn;
  verifyClerkWebhook?: VerifyWebhookFn;
  clerkAdmin?: ClerkAdminClient;
}

export function createApp(deps: AppDependencies = {}) {
  const app = new Hono<AppEnv>();

  app.use('*', securityHeaders);
  app.use(
    '/api/v1/*',
    cors({
      origin: (origin, c) => (origin && origin === c.env.FRONTEND_ORIGIN ? origin : ''),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
      exposeHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );
  app.use('/api/v1/*', verifyOriginOnMutation);

  app.route('/api/v1', healthRoutes);
  app.route('/api/v1/demo-auth', demoAuthRoutes);
  app.route('/api/v1/webhooks', createWebhookRoutes(deps.verifyClerkWebhook));
  // Unauthenticated public guardian consent endpoints (token-gated via SHA-256 hash)
  app.route('/api/v1/public/consents', publicConsentsRoutes);

  const requireAuth = createRequireAuth(deps.verifyClerkToken);
  for (const pattern of [
    '/api/v1/auth/*',
    '/api/v1/users',
    '/api/v1/users/*',
    '/api/v1/audit-logs',
    '/api/v1/reference',
    '/api/v1/locations',
    '/api/v1/locations/*',
    '/api/v1/batches',
    '/api/v1/batches/*',
    '/api/v1/squads',
    '/api/v1/squads/*',
    '/api/v1/students',
    '/api/v1/students/*',
    '/api/v1/guardians',
    '/api/v1/guardians/*',
    '/api/v1/sessions',
    '/api/v1/sessions/*',
    '/api/v1/dashboard/*',
    '/api/v1/enquiries',
    '/api/v1/enquiries/*',
    '/api/v1/trials',
    '/api/v1/trials/*',
    '/api/v1/fees',
    '/api/v1/fees/*',
    '/api/v1/consents',
    '/api/v1/consents/*',
    '/api/v1/assessments',
    '/api/v1/assessments/*',
    '/api/v1/communications',
    '/api/v1/communications/*',
    '/api/v1/tournaments',
    '/api/v1/tournaments/*',
  ]) {
    app.use(pattern, requireAuth);
  }

  const getClerkAdmin = (env: AppEnv['Bindings']) => {
    if (deps.clerkAdmin) return deps.clerkAdmin;
    if (env.CLERK_SECRET_KEY) return createClerkAdminClient(env.CLERK_SECRET_KEY);
    if (isStagingDemoAuthEnabled(env)) return createDemoNoopClerkAdminClient();
    throw new AppError(500, 'INTERNAL_ERROR', 'Clerk secret key is not configured.');
  };

  app.route('/api/v1/auth', authRoutes);
  app.route('/api/v1/users', createUsersRoutes(getClerkAdmin));
  app.route('/api/v1/audit-logs', auditRoutes);
  app.route('/api/v1/reference', referenceRoutes);
  app.route('/api/v1/locations', locationsRoutes);
  app.route('/api/v1/batches', batchesRoutes);
  app.route('/api/v1/squads', squadsRoutes);
  app.route('/api/v1/students', studentsRoutes);
  app.route('/api/v1/guardians', guardiansRoutes);
  app.route('/api/v1/sessions', sessionsRoutes);
  app.route('/api/v1/dashboard', dashboardRoutes);
  app.route('/api/v1/enquiries', enquiriesRoutes);
  app.route('/api/v1/trials', trialsRoutes);
  app.route('/api/v1/fees', feesRoutes);
  app.route('/api/v1/consents', consentsRoutes);
  app.route('/api/v1/assessments', assessmentsRoutes);
  app.route('/api/v1/communications', communicationsRoutes);
  app.route('/api/v1/tournaments', tournamentsRoutes);

  app.notFound(() => {
    throw new AppError(404, 'NOT_FOUND', 'Endpoint not found.');
  });

  app.onError((err, c) => errorResponse(c, err));

  return app;
}

const app = createApp();
export default app;
