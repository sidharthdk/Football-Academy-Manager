import { Hono } from 'hono';
import type { AppEnv } from '../env.js';

export const healthRoutes = new Hono<AppEnv>();

healthRoutes.get('/health', async (c) => {
  await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  return c.json({
    status: 'ok',
    database: 'ok',
    env: c.env.APP_ENV,
  });
});
