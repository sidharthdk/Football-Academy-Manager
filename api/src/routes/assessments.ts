import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  createAssessmentSchema,
  listAssessmentsQuerySchema,
  updateAssessmentSchema,
} from '../schemas/assessments.js';
import {
  createAssessment,
  listAssessments,
  updateAssessment,
} from '../services/assessmentsService.js';

export const assessmentsRoutes = new Hono<AppEnv>();

assessmentsRoutes.get('/', async (c) => {
  const query = parseQuery(c, listAssessmentsQuerySchema);
  const result = await listAssessments(c.env.DB, c.get('auth'), query);
  return c.json(result);
});

assessmentsRoutes.post('/', async (c) => {
  const body = await parseJsonBody(c, createAssessmentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const assessment = await createAssessment(c.env.DB, c.get('auth'), body, ip);
  return c.json({ assessment }, 201);
});

assessmentsRoutes.patch('/:id', async (c) => {
  const body = await parseJsonBody(c, updateAssessmentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const assessment = await updateAssessment(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ assessment });
});
