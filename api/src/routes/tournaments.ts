import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireRole } from '../middleware/rbac.js';
import { parseJsonBody } from '../middleware/validate.js';
import {
  createTournamentMatchSchema,
  createTournamentSchema,
  updateTournamentMatchSchema,
  updateTournamentSchema,
  upsertTournamentParticipantsSchema,
} from '../schemas/tournaments.js';
import {
  createTournament,
  createTournamentMatch,
  getTournamentDetail,
  listTournaments,
  updateTournament,
  updateTournamentMatch,
  upsertTournamentParticipants,
} from '../services/tournamentsService.js';

export const tournamentsRoutes = new Hono<AppEnv>();

tournamentsRoutes.get('/', async (c) => {
  const includePast = c.req.query('includePast') === 'true';
  const items = await listTournaments(c.env.DB, c.get('auth'), includePast);
  return c.json({ items });
});

tournamentsRoutes.get('/:id', async (c) => {
  const detail = await getTournamentDetail(c.env.DB, c.get('auth'), c.req.param('id'));
  return c.json(detail);
});

tournamentsRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createTournamentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const tournament = await createTournament(c.env.DB, c.get('auth'), body, ip);
  return c.json({ tournament }, 201);
});

tournamentsRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, updateTournamentSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const tournament = await updateTournament(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ tournament });
});

tournamentsRoutes.post('/:id/matches', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createTournamentMatchSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const match = await createTournamentMatch(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json({ match }, 201);
});

tournamentsRoutes.patch('/:id/matches/:matchId', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, updateTournamentMatchSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const match = await updateTournamentMatch(
    c.env.DB,
    c.get('auth'),
    c.req.param('id'),
    c.req.param('matchId'),
    body,
    ip,
  );
  return c.json({ match });
});

tournamentsRoutes.put('/:id/participants', async (c) => {
  const body = await parseJsonBody(c, upsertTournamentParticipantsSchema);
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const detail = await upsertTournamentParticipants(c.env.DB, c.get('auth'), c.req.param('id'), body, ip);
  return c.json(detail);
});
