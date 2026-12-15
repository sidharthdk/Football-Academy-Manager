import type { MiddlewareHandler } from 'hono';
import type { Context } from 'hono';
import type { AppEnv, Role } from '../env.js';
import { AppError } from '../lib/errors.js';

export function requireRole(...roles: Role[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const auth = c.get('auth');
    if (!auth) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    if (!roles.includes(auth.role)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.');
    }
    await next();
  };
}

export function getCoachSquadScope(c: Context<AppEnv>): Set<string> | null {
  const auth = c.get('auth');
  if (!auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  return auth.role === 'admin' ? null : new Set(auth.squadIds);
}

export function assertSquadAccess(c: Context<AppEnv>, squadId: string): void {
  const scope = getCoachSquadScope(c);
  if (scope !== null && !scope.has(squadId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only access your assigned squads.');
  }
}
