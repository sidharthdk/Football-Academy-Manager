import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  cancelSessionSchema,
  createSessionSchema,
  generateSessionsSchema,
  listSessionsQuerySchema,
  saveAttendanceSchema,
} from '../schemas/sessions.js';
import {
  cancelTrainingSession,
  createSession,
  generateSessions,
  getSessionDetail,
  listSessions,
  restoreTrainingSession,
  saveSessionAttendance,
} from '../services/sessionsService.js';

export const sessionsRoutes = new Hono<AppEnv>();

sessionsRoutes.get('/', async (c) => {
  const query = parseQuery(c, listSessionsQuerySchema);
  const items = await listSessions(c.env.DB, c.get('auth'), query);
  return c.json({ items });
});

sessionsRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createSessionSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const session = await createSession(c.env.DB, c.get('auth'), body, ip);
  return c.json({ session }, 201);
});

sessionsRoutes.post('/generate', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, generateSessionsSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const result = await generateSessions(c.env.DB, c.get('auth'), body, ip);
  return c.json(result, 201);
});

sessionsRoutes.get('/:id', async (c) => {
  const detail = await getSessionDetail(c.env.DB, c.get('auth'), c.req.param('id'));
  return c.json(detail);
});

sessionsRoutes.put('/:id/attendance', async (c) => {
  const body = await parseJsonBody(c, saveAttendanceSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const detail = await saveSessionAttendance(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json(detail);
});

sessionsRoutes.post('/:id/cancel', async (c) => {
  const body = await parseJsonBody(c, cancelSessionSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const session = await cancelTrainingSession(c.env.DB, c.get('auth'), c.req.param('id'), body.reason, ip);
  return c.json({ session });
});

sessionsRoutes.post('/:id/restore', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const session = await restoreTrainingSession(c.env.DB, c.get('auth'), c.req.param('id'), ip);
  return c.json({ session });
});
