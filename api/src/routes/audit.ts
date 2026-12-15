import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseQuery } from '../middleware/validate.js';
import { listAuditLogsQuerySchema } from '../schemas/audit.js';
import { listAuditLogs } from '../services/audit.js';

export const auditRoutes = new Hono<AppEnv>();

auditRoutes.use('*', requireRole('admin'));

auditRoutes.get('/', async (c) => {
  const query = parseQuery(c, listAuditLogsQuerySchema);
  const result = await listAuditLogs(c.env.DB, query);
  return c.json(result);
});
