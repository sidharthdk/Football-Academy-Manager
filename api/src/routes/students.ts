import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody, parseQuery } from '../middleware/validate.js';
import {
  createStudentSchema,
  linkGuardianSchema,
  listStudentsQuerySchema,
  medicalProfileSchema,
  transferEnrollmentSchema,
  updateStudentSchema,
} from '../schemas/students.js';
import {
  addGuardianToStudent,
  archiveStudent,
  createStudent,
  getStudentMedical,
  getStudentProfile,
  listStudents,
  transferStudentEnrollment,
  unlinkGuardianFromStudent,
  updateStudent,
  upsertStudentMedical,
} from '../services/studentsService.js';

export const studentsRoutes = new Hono<AppEnv>();

studentsRoutes.get('/', async (c) => {
  const query = parseQuery(c, listStudentsQuerySchema);
  const result = await listStudents(c.env.DB, c.get('auth'), query);
  return c.json(result);
});

studentsRoutes.get('/:id', async (c) => {
  const profile = await getStudentProfile(c.env.DB, c.get('auth'), c.req.param('id'));
  return c.json(profile);
});

studentsRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createStudentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const player = await createStudent(c.env.DB, c.get('auth'), body, ip);
  return c.json({ player }, 201);
});

studentsRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, updateStudentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const player = await updateStudent(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ player });
});

studentsRoutes.delete('/:id', requireRole('admin'), async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? null;
  await archiveStudent(c.env.DB, c.get('auth'), c.req.param('id'), ip);
  return c.body(null, 204);
});

studentsRoutes.post('/:id/enrollments', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, transferEnrollmentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const player = await transferStudentEnrollment(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ player }, 201);
});

studentsRoutes.get('/:id/medical', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const medical = await getStudentMedical(c.env.DB, c.get('auth'), c.req.param('id'), ip);
  return c.json({ medical });
});

studentsRoutes.put('/:id/medical', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, medicalProfileSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const medical = await upsertStudentMedical(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ medical });
});

studentsRoutes.post('/:id/guardians', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, linkGuardianSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const guardian = await addGuardianToStudent(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ guardian }, 201);
});

studentsRoutes.delete('/:id/guardians/:guardianId', requireRole('admin'), async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? null;
  await unlinkGuardianFromStudent(
    c.env.DB,
    c.get('auth'),
    c.req.param('id'),
    c.req.param('guardianId'),
    ip,
  );
  return c.body(null, 204);
});
