import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  createFeeChargeSchema,
  createFollowupSchema,
  listFeeChargesQuerySchema,
  recordPaymentSchema,
  voidPaymentSchema,
  waiveFeeChargeSchema,
} from '../schemas/fees.js';
import {
  createFeeCharge,
  getFeeChargeDetail,
  listFeeCategories,
  listFeeCharges,
  logFeeFollowup,
  recordFeePayment,
  voidFeePayment,
  waiveFeeCharge,
} from '../services/feesService.js';

export const feesRoutes = new Hono<AppEnv>();
feesRoutes.use('*', requireRole('admin'));

feesRoutes.get('/categories', async (c) => {
  const items = await listFeeCategories(c.env.DB);
  return c.json({ items });
});

feesRoutes.get('/charges', async (c) => {
  const query = parseQuery(c, listFeeChargesQuerySchema);
  const result = await listFeeCharges(c.env.DB, query);
  return c.json(result);
});

feesRoutes.post('/charges', async (c) => {
  const body = await parseJsonBody(c, createFeeChargeSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const charge = await createFeeCharge(c.env.DB, c.get('auth'), body, ip);
  return c.json({ charge }, 201);
});

feesRoutes.get('/charges/:id', async (c) => {
  const detail = await getFeeChargeDetail(c.env.DB, c.req.param('id'));
  return c.json(detail);
});

feesRoutes.post('/charges/:id/payments', async (c) => {
  const body = await parseJsonBody(c, recordPaymentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const result = await recordFeePayment(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json(
    { payment: result.payment, charge: result.charge },
    result.idempotentReplay ? 200 : 201,
  );
});

feesRoutes.post('/payments/:id/void', async (c) => {
  const body = await parseJsonBody(c, voidPaymentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const result = await voidFeePayment(c.env.DB, c.get('auth'), c.req.param('id'), body.reason, ip);
  return c.json(result);
});

feesRoutes.post('/charges/:id/followups', async (c) => {
  const body = await parseJsonBody(c, createFollowupSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const followup = await logFeeFollowup(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ followup }, 201);
});

feesRoutes.post('/charges/:id/waive', async (c) => {
  const body = await parseJsonBody(c, waiveFeeChargeSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const charge = await waiveFeeCharge(c.env.DB, c.get('auth'), c.req.param('id'), body.reason, ip);
  return c.json({ charge });
});
