import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { AppError } from '../lib/errors.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import { findUserById, listUsers } from '../repositories/usersRepo.js';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from '../schemas/users.js';
import type { ClerkAdminClient } from '../services/clerkAdmin.js';
import { inviteStaffUser, resendStaffInvite, updateStaffUser } from '../services/usersService.js';

export function createUsersRoutes(getClerkAdmin: (env: AppEnv['Bindings']) => ClerkAdminClient) {
  const routes = new Hono<AppEnv>();

  routes.use('*', requireRole('admin'));

  routes.get('/', async (c) => {
    const query = parseQuery(c, listUsersQuerySchema);
    const items = await listUsers(c.env.DB, query);
    return c.json({ items });
  });

  routes.get('/:id', async (c) => {
    const user = await findUserById(c.env.DB, c.req.param('id'));
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Staff member not found.');
    return c.json({ user });
  });

  routes.post('/', async (c) => {
    const body = await parseJsonBody(c, createUserSchema);
    const actor = c.get('auth');
    const ip = c.req.header('cf-connecting-ip') ?? null;
    const result = await inviteStaffUser(
      c.env.DB,
      getClerkAdmin(c.env),
      actor,
      body,
      c.env.FRONTEND_ORIGIN,
      ip,
    );
    return c.json(result, 201);
  });

  routes.patch('/:id', async (c) => {
    const body = await parseJsonBody(c, updateUserSchema);
    const actor = c.get('auth');
    const ip = c.req.header('cf-connecting-ip') ?? null;
    const user = await updateStaffUser(
      c.env.DB,
      getClerkAdmin(c.env),
      actor,
      c.req.param('id'),
      body,
      ip,
    );
    return c.json({ user });
  });

  routes.post('/:id/resend-invite', async (c) => {
    const actor = c.get('auth');
    const ip = c.req.header('cf-connecting-ip') ?? null;
    const result = await resendStaffInvite(
      c.env.DB,
      getClerkAdmin(c.env),
      actor,
      c.req.param('id'),
      c.env.FRONTEND_ORIGIN,
      ip,
    );
    return c.json(result, 200);
  });

  return routes;
}
