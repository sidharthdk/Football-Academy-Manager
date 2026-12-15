import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  createMessageTemplateSchema,
  listMessageLogsQuerySchema,
  sendCommunicationSchema,
} from '../schemas/communications.js';
import {
  createMessageTemplate,
  listMessageLogs,
  listMessageTemplates,
  sendCommunication,
} from '../services/communicationsService.js';

export const communicationsRoutes = new Hono<AppEnv>();

communicationsRoutes.get('/templates', async (c) => {
  const items = await listMessageTemplates(c.env.DB, c.get('auth'));
  return c.json({ items });
});

communicationsRoutes.post('/templates', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createMessageTemplateSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const template = await createMessageTemplate(c.env.DB, c.get('auth'), body, ip);
  return c.json({ template }, 201);
});

communicationsRoutes.get('/logs', async (c) => {
  const query = parseQuery(c, listMessageLogsQuerySchema);
  const result = await listMessageLogs(c.env.DB, c.get('auth'), query);
  return c.json(result);
});

communicationsRoutes.post('/send', async (c) => {
  const body = await parseJsonBody(c, sendCommunicationSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const result = await sendCommunication(c.env.DB, c.get('auth'), body, ip);
  return c.json(result, 201);
});
