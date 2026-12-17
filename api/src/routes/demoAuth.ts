import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Role } from '../env.js';
import { nowUTC } from '../lib/dates.js';
import {
  DEMO_ACCOUNT_IDS,
  checkDemoRateLimit,
  isStagingDemoAuthEnabled,
  signDemoSessionToken,
  type DemoAccountId,
} from '../lib/demoAuth.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../middleware/validate.js';
import { buildAuditStatement } from '../services/audit.js';

interface DemoUserRow {
  id: DemoAccountId;
  clerk_user_id: string | null;
  name: string;
  email: string;
  phone: string;
  role: Role;
}

const createSessionSchema = z
  .object({
    accountId: z.enum(DEMO_ACCOUNT_IDS),
  })
  .strict();

export const demoAuthRoutes = new Hono<AppEnv>();

demoAuthRoutes.get('/accounts', async (c) => {
  if (!isStagingDemoAuthEnabled(c.env)) {
    throw new AppError(403, 'DEMO_AUTH_DISABLED', 'Staging demo authentication is not enabled.');
  }

  const usersRes = await c.env.DB.prepare(
    `SELECT id, name, role
     FROM users
     WHERE id IN ('stf-01', 'stf-03', 'stf-04')
       AND is_active = 1
       AND status = 'active'
       AND clerk_user_id IS NOT NULL
     ORDER BY CASE id WHEN 'stf-01' THEN 1 WHEN 'stf-03' THEN 2 WHEN 'stf-04' THEN 3 ELSE 4 END`,
  ).all<{ id: DemoAccountId; name: string; role: Role }>();

  const assignmentsRes = await c.env.DB.prepare(
    `SELECT ca.user_id, sq.name AS squad_name
     FROM coach_assignments ca
     JOIN squads sq ON sq.id = ca.squad_id
     WHERE ca.user_id IN ('stf-01', 'stf-03', 'stf-04')
       AND ca.effective_to IS NULL
     ORDER BY sq.name`,
  ).all<{ user_id: string; squad_name: string }>();

  const squadsByUser = new Map<string, string[]>();
  for (const row of assignmentsRes.results ?? []) {
    const list = squadsByUser.get(row.user_id) ?? [];
    list.push(row.squad_name);
    squadsByUser.set(row.user_id, list);
  }

  return c.json({
    accounts: (usersRes.results ?? []).map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      squadNames: squadsByUser.get(u.id) ?? [],
    })),
  });
});

demoAuthRoutes.post('/session', async (c) => {
  if (!isStagingDemoAuthEnabled(c.env)) {
    throw new AppError(403, 'DEMO_AUTH_DISABLED', 'Staging demo authentication is not enabled.');
  }

  const clientIp = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'unknown';
  const limit = checkDemoRateLimit(clientIp);
  if (!limit.allowed) {
    c.header('Retry-After', String(limit.retryAfterSeconds));
    throw new AppError(
      429,
      'TOO_MANY_REQUESTS',
      'Too many demo sign-in attempts. Please wait a few minutes and try again.',
    );
  }

  const body = await parseJsonBody(c, createSessionSchema);

  const user = await c.env.DB.prepare(
    `SELECT id, clerk_user_id, name, email, phone, role
     FROM users
     WHERE id = ?1 AND is_active = 1 AND status = 'active'`,
  )
    .bind(body.accountId)
    .first<DemoUserRow>();

  if (!user || !user.clerk_user_id) {
    throw new AppError(404, 'NOT_FOUND', 'Demo account is not available.');
  }

  let squadIds: string[] = [];
  if (user.role === 'coach') {
    const assignments = await c.env.DB.prepare(
      `SELECT squad_id
       FROM coach_assignments
       WHERE user_id = ?1 AND effective_to IS NULL`,
    )
      .bind(user.id)
      .all<{ squad_id: string }>();
    squadIds = (assignments.results ?? []).map((r) => r.squad_id);
  }

  const { token, expiresAt } = await signDemoSessionToken(
    { sub: user.clerk_user_id, uid: user.id },
    c.env.DEMO_SESSION_SECRET!,
  );

  await c.env.DB.batch([
    buildAuditStatement(c.env.DB, {
      actorUserId: user.id,
      actorName: user.name,
      category: 'auth',
      action: 'demo.session_issued',
      entityType: 'user',
      entityId: user.id,
      summary: `Issued staging demo session for ${user.name} (${user.role})`,
      ipAddress: clientIp === 'unknown' ? null : clientIp,
      createdAt: nowUTC(),
    }),
  ]);

  return c.json(
    {
      token,
      expiresAt,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        phone: user.phone,
        email: user.email,
        squadIds,
      },
    },
    201,
  );
});
