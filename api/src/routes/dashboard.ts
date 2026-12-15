import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseQuery } from '../middleware/validate.js';
import { isoDateSchema } from '../schemas/common.js';
import { getAdminDashboard, getCoachDashboard } from '../services/dashboardService.js';

const dashboardQuerySchema = z.object({
  date: isoDateSchema.optional(),
  coachId: z.string().trim().min(1).optional(),
});

export const dashboardRoutes = new Hono<AppEnv>();

dashboardRoutes.get('/admin', requireRole('admin'), async (c) => {
  const query = parseQuery(c, dashboardQuerySchema);
  const data = await getAdminDashboard(c.env.DB, query.date);
  return c.json(data);
});

dashboardRoutes.get('/coach', async (c) => {
  const query = parseQuery(c, dashboardQuerySchema);
  const data = await getCoachDashboard(c.env.DB, c.get('auth'), query.coachId, query.date);
  return c.json(data);
});
