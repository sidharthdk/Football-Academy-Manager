import { verifyToken } from '@clerk/backend';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Role, UserStatus } from '../env.js';
import { isStagingDemoAuthEnabled, verifyDemoSessionToken } from '../lib/demoAuth.js';
import { AppError } from '../lib/errors.js';

export interface VerifiedClerkToken {
  sub: string;
}

export type VerifyClerkTokenFn = (
  token: string,
  env: AppEnv['Bindings'],
) => Promise<VerifiedClerkToken>;

const DEV_CLERK_ID_RE = /^dev_clerk_[a-zA-Z0-9_-]+$/;

const defaultVerifyClerkToken: VerifyClerkTokenFn = async (token, env) => {
  // Explicitly gated local development auth for seeded test accounts only.
  // Never active when APP_ENV !== 'development' or DEV_LOCAL_AUTH !== 'true'.
  if (env.APP_ENV === 'development' && env.DEV_LOCAL_AUTH === 'true' && token.startsWith('dev:')) {
    const sub = token.slice('dev:'.length).trim();
    if (!DEV_CLERK_ID_RE.test(sub)) {
      throw new Error('Invalid local development token subject.');
    }
    return { sub };
  }

  // Dedicated staging-only signed demo session tokens.
  // Unconditionally rejected in production or when DEMO_AUTH_ENABLED !== 'true'.
  if (token.startsWith('demo.')) {
    if (!isStagingDemoAuthEnabled(env)) {
      throw new Error('Staging demo authentication is not active.');
    }
    const verified = await verifyDemoSessionToken(token, env.DEMO_SESSION_SECRET!);
    return { sub: verified.sub };
  }

  if (!env.CLERK_JWT_KEY && !env.CLERK_SECRET_KEY) {
    throw new Error('Clerk token verification keys are not configured.');
  }

  const claims = await verifyToken(token, {
    ...(env.CLERK_JWT_KEY ? { jwtKey: env.CLERK_JWT_KEY } : { secretKey: env.CLERK_SECRET_KEY! }),
    ...(env.FRONTEND_ORIGIN ? { authorizedParties: [env.FRONTEND_ORIGIN] } : {}),
  });
  return { sub: claims.sub };
};

interface DbUserRow {
  id: string;
  clerk_user_id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  is_active: number;
}

/**
 * Verifies Clerk session JWT on every protected request, maps `sub` -> D1 `users`,
 * enforces active staff allowlist (0-second revocation), and loads Coach squad scope.
 */
export function createRequireAuth(
  verifyFn: VerifyClerkTokenFn = defaultVerifyClerkToken,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const authHeader = c.req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }

    let claims: VerifiedClerkToken;
    try {
      claims = await verifyFn(token, c.env);
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Session token is invalid or expired.');
    }

    const user = await c.env.DB.prepare(
      `SELECT id, clerk_user_id, name, email, phone, role, status, is_active
       FROM users
       WHERE clerk_user_id = ?1`,
    )
      .bind(claims.sub)
      .first<DbUserRow>();

    if (!user) {
      throw new AppError(
        403,
        'ACCOUNT_NOT_PROVISIONED',
        'Your Clerk account is not linked to an academy staff profile.',
      );
    }

    if (user.is_active !== 1 || user.status !== 'active') {
      throw new AppError(
        403,
        'ACCOUNT_DEACTIVATED',
        'Your academy staff access has been deactivated. Contact an administrator.',
      );
    }

    let squadIds: string[] = [];
    if (user.role === 'coach') {
      const assignments = await c.env.DB.prepare(
        `SELECT squad_id
         FROM coach_assignments
         WHERE user_id = ?1 AND effective_to IS NULL`,
      )
        .bind(user.id)
        .all<{ squad_id: string }>();
      squadIds = (assignments.results ?? []).map((row) => row.squad_id);
    }

    c.set('auth', {
      id: user.id,
      clerkUserId: user.clerk_user_id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: user.status,
      squadIds,
    });

    await next();
  };
}
