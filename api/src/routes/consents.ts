import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  createConsentRequestSchema,
  listConsentsQuerySchema,
  submitPublicConsentSchema,
  withdrawConsentSchema,
} from '../schemas/consents.js';
import {
  createConsentRequest,
  getPublicConsentByToken,
  listConsentEvents,
  listConsentRecords,
  listConsentTemplates,
  submitPublicConsentByToken,
  withdrawConsentRecord,
} from '../services/consentsService.js';

export const consentsRoutes = new Hono<AppEnv>();
consentsRoutes.use('*', requireRole('admin'));

consentsRoutes.get('/templates', async (c) => {
  const items = await listConsentTemplates(c.env.DB);
  return c.json({ items });
});

consentsRoutes.get('/', async (c) => {
  const query = parseQuery(c, listConsentsQuerySchema);
  const result = await listConsentRecords(c.env.DB, query);
  return c.json(result);
});

consentsRoutes.post('/', async (c) => {
  const body = await parseJsonBody(c, createConsentRequestSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const result = await createConsentRequest(c.env.DB, c.get('auth'), body, ip);
  return c.json(result, 201);
});

consentsRoutes.get('/:id/events', async (c) => {
  const events = await listConsentEvents(c.env.DB, c.req.param('id'));
  return c.json({ events });
});

consentsRoutes.post('/:id/withdraw', async (c) => {
  const body = await parseJsonBody(c, withdrawConsentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const record = await withdrawConsentRecord(c.env.DB, c.get('auth'), c.req.param('id'), body.reason, ip);
  return c.json({ record });
});

/* ---------- Unauthenticated Public Guardian Routes ---------- */

export const publicConsentsRoutes = new Hono<AppEnv>();

publicConsentsRoutes.get('/:token', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const ua = c.req.header('user-agent') ?? null;
  const consent = await getPublicConsentByToken(c.env.DB, c.req.param('token'), ip, ua);
  return c.json({ consent });
});

publicConsentsRoutes.post('/:token/submit', async (c) => {
  const body = await parseJsonBody(c, submitPublicConsentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const ua = c.req.header('user-agent') ?? null;
  const result = await submitPublicConsentByToken(c.env.DB, c.req.param('token'), body, ip, ua);
  return c.json(result);
});
