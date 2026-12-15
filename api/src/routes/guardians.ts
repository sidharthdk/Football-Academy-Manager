import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import { listGuardiansQuerySchema, updateGuardianSchema } from '../schemas/students.js';
import { searchGuardians, updateGuardian } from '../services/studentsService.js';

export const guardiansRoutes = new Hono<AppEnv>();

guardiansRoutes.use('*', requireRole('admin'));

guardiansRoutes.get('/', async (c) => {
  const query = parseQuery(c, listGuardiansQuerySchema);
  const items = await searchGuardians(c.env.DB, query);
  return c.json({ items });
});

guardiansRoutes.patch('/:id', async (c) => {
  const body = await parseJsonBody(c, updateGuardianSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const guardian = await updateGuardian(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ guardian });
});
