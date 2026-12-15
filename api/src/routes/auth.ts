import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';

export const authRoutes = new Hono<AppEnv>();

/**
 * Returns the authenticated academy staff profile resolved from D1.
 * Frontend uses this instead of any client-side role switcher.
 */
authRoutes.get('/me', (c) => {
  const auth = c.get('auth');
  return c.json({
    user: {
      id: auth.id,
      name: auth.name,
      role: auth.role,
      phone: auth.phone,
      email: auth.email,
      squadIds: auth.squadIds,
    },
  });
});

/** Admin-only diagnostic check for role-based enforcement tests. */
authRoutes.get('/admin-check', requireRole('admin'), (c) => {
  return c.json({ ok: true, role: c.get('auth').role });
});
