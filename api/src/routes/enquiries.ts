import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  convertEnquirySchema,
  createEnquirySchema,
  createTrialSchema,
  listEnquiriesQuerySchema,
  listTrialsQuerySchema,
  updateEnquirySchema,
  updateTrialSchema,
} from '../schemas/enquiries.js';
import {
  convertEnquiryToPlayer,
  createEnquiry,
  createTrial,
  listEnquiries,
  listTrials,
  updateEnquiry,
  updateTrial,
} from '../services/enquiriesService.js';

export const enquiriesRoutes = new Hono<AppEnv>();
enquiriesRoutes.use('*', requireRole('admin'));

enquiriesRoutes.get('/', async (c) => {
  const query = parseQuery(c, listEnquiriesQuerySchema);
  const result = await listEnquiries(c.env.DB, query);
  return c.json(result);
});

enquiriesRoutes.post('/', async (c) => {
  const body = await parseJsonBody(c, createEnquirySchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const enquiry = await createEnquiry(c.env.DB, c.get('auth'), body, ip);
  return c.json({ enquiry }, 201);
});

enquiriesRoutes.patch('/:id', async (c) => {
  const body = await parseJsonBody(c, updateEnquirySchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const enquiry = await updateEnquiry(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ enquiry });
});

enquiriesRoutes.post('/:id/convert', async (c) => {
  const body = await parseJsonBody(c, convertEnquirySchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const result = await convertEnquiryToPlayer(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json(result, 201);
});

export const trialsRoutes = new Hono<AppEnv>();
trialsRoutes.use('*', requireRole('admin'));

trialsRoutes.get('/', async (c) => {
  const query = parseQuery(c, listTrialsQuerySchema);
  const items = await listTrials(c.env.DB, query);
  return c.json({ items });
});

trialsRoutes.post('/', async (c) => {
  const body = await parseJsonBody(c, createTrialSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const trial = await createTrial(c.env.DB, c.get('auth'), body, ip);
  return c.json({ trial }, 201);
});

trialsRoutes.patch('/:id', async (c) => {
  const body = await parseJsonBody(c, updateTrialSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const trial = await updateTrial(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ trial });
});
