import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../../src/env.js';
import { createApp } from '../../src/index.js';
import type { ClerkAdminClient } from '../../src/services/clerkAdmin.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');

function setupTestContext() {
  const db = new TestD1Database();
  db.exec(mig1);
  db.exec(mig2);
  db.exec(`
    INSERT INTO locations (id, name, area, is_active, created_at, updated_at)
    VALUES ('loc-1', 'Anna Nagar Ground', 'Anna Nagar', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO batches (id, name, location_id, days_json, start_time, end_time, is_active, created_at, updated_at)
    VALUES ('bt-1', 'Anna Nagar morning', 'loc-1', '["Tue","Thu","Sat"]', '06:00', '07:30', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO squads (id, name, age_group, default_batch_id, is_active, created_at, updated_at) VALUES
      ('sq-u14a', 'U14 Academy A', 'U14', 'bt-1', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('sq-u16a', 'U16 Academy', 'U16', 'bt-1', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES
      ('usr-admin', 'clerk_admin_1', 'Priya Raghavan', 'priya@academy.invalid', '9840112233', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-coach', 'clerk_coach_1', 'Karthik Subramanian', 'karthik@academy.invalid', '9003145678', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, created_at, updated_at)
    VALUES ('ca-1', 'usr-coach', 'sq-u14a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
  `);

  const env: Bindings = {
    DB: db.asD1(),
    APP_ENV: 'development',
    FRONTEND_ORIGIN: 'http://localhost:5173',
    CLERK_SECRET_KEY: 'sk_test_mock',
    CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_test_mock',
  };

  const clerkAdmin: ClerkAdminClient = {
    inviteUser: vi.fn(async ({ emailAddress }) => ({ invitationId: `inv_${emailAddress}` })),
    banUser: vi.fn(async () => undefined),
    unbanUser: vi.fn(async () => undefined),
  };

  const app = createApp({
    verifyClerkToken: async (token) => {
      if (token === 'invalid') throw new Error('bad token');
      return { sub: token };
    },
    clerkAdmin,
  });

  return { db, env, clerkAdmin, app };
}

describe('Staff /api/v1/users management, immediate revocation & /api/v1/audit-logs', () => {
  const dbs: TestD1Database[] = [];
  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
  });

  it('denies Coach access to /users and /audit-logs with 403', async () => {
    const { db, env, app } = setupTestContext();
    dbs.push(db);

    const resUsers = await app.request('/api/v1/users', { headers: { Authorization: 'Bearer clerk_coach_1' } }, env);
    expect(resUsers.status).toBe(403);

    const resAudit = await app.request('/api/v1/audit-logs', { headers: { Authorization: 'Bearer clerk_coach_1' } }, env);
    expect(resAudit.status).toBe(403);
  });

  it('invites a new Coach with squad assignments and prevents duplicate email/phone or Admin squad assignment', async () => {
    const { db, env, clerkAdmin, app } = setupTestContext();
    dbs.push(db);

    const createRes = await app.request(
      '/api/v1/users',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer clerk_admin_1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Divya Krishnan',
          email: 'Divya.K@academy.invalid',
          phone: '+91 91760 22841',
          role: 'coach',
          squadIds: ['sq-u14a', 'sq-u16a'],
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      user: { id: string; email: string; phone: string; status: string; squadIds: string[] };
      invitationId: string;
    };
    expect(created.user.email).toBe('divya.k@academy.invalid');
    expect(created.user.phone).toBe('9176022841');
    expect(created.user.status).toBe('invited');
    expect(created.user.squadIds).toEqual(['sq-u14a', 'sq-u16a']);
    expect(clerkAdmin.inviteUser).toHaveBeenCalledTimes(1);

    // sq-u14a already had usr-coach as lead, so Divya is assistant; sq-u16a had no lead, so Divya is lead
    const divyaAssignments = db.sqlite
      .prepare('SELECT squad_id, assignment_role FROM coach_assignments WHERE user_id = ? ORDER BY squad_id')
      .all(created.user.id) as Array<{ squad_id: string; assignment_role: string }>;
    expect(divyaAssignments).toEqual([
      { squad_id: 'sq-u14a', assignment_role: 'assistant' },
      { squad_id: 'sq-u16a', assignment_role: 'lead' },
    ]);

    // Duplicate email -> 409
    const dupEmail = await app.request(
      '/api/v1/users',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Another Name',
          email: 'divya.k@academy.invalid',
          phone: '9884471205',
          role: 'coach',
        }),
      },
      env,
    );
    expect(dupEmail.status).toBe(409);

    // Admin with squadIds -> 422
    const adminWithSquads = await app.request(
      '/api/v1/users',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'New Admin',
          email: 'admin2@academy.invalid',
          phone: '9884471205',
          role: 'admin',
          squadIds: ['sq-u14a'],
        }),
      },
      env,
    );
    expect(adminWithSquads.status).toBe(422);

    // Resend invite works while status === 'invited'
    const resendOk = await app.request(
      `/api/v1/users/${created.user.id}/resend-invite`,
      { method: 'POST', headers: { Authorization: 'Bearer clerk_admin_1' } },
      env,
    );
    expect(resendOk.status).toBe(200);

    // Resend invite fails for already active user
    const resendActive = await app.request(
      '/api/v1/users/usr-coach/resend-invite',
      { method: 'POST', headers: { Authorization: 'Bearer clerk_admin_1' } },
      env,
    );
    expect(resendActive.status).toBe(422);
  });

  it('deactivates Coach immediately (0-second revocation + Clerk ban) and restores access on reactivation', async () => {
    const { db, env, clerkAdmin, app } = setupTestContext();
    dbs.push(db);

    const deactivateRes = await app.request(
      '/api/v1/users/usr-coach',
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer clerk_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: false }),
      },
      env,
    );
    expect(deactivateRes.status).toBe(200);
    expect(clerkAdmin.banUser).toHaveBeenCalledWith('clerk_coach_1');

    // Immediate next request with Coach's existing valid JWT fails with 403
    const blockedMe = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer clerk_coach_1' } },
      env,
    );
    expect(blockedMe.status).toBe(403);

    // Reactivate Coach -> calls Clerk unbanUser and restores access
    const reactivateRes = await app.request(
      '/api/v1/users/usr-coach',
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer clerk_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: true }),
      },
      env,
    );
    expect(reactivateRes.status).toBe(200);
    expect(clerkAdmin.unbanUser).toHaveBeenCalledWith('clerk_coach_1');

    const restoredMe = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer clerk_coach_1' } },
      env,
    );
    expect(restoredMe.status).toBe(200);
  });

  it('promotes Coach to Admin cleanly (closing active assignments) and blocks self/last-admin deactivation', async () => {
    const { db, env, app } = setupTestContext();
    dbs.push(db);

    // Self-deactivation blocked
    const selfDeactivate = await app.request(
      '/api/v1/users/usr-admin',
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer clerk_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: false }),
      },
      env,
    );
    expect(selfDeactivate.status).toBe(422);

    // Promote Coach -> Admin (trigger allows this because active coach_assignments are closed first)
    const promoteRes = await app.request(
      '/api/v1/users/usr-coach',
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer clerk_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'admin' }),
      },
      env,
    );
    expect(promoteRes.status).toBe(200);
    const promoted = (await promoteRes.json()) as { user: { role: string; squadIds: string[] } };
    expect(promoted.user.role).toBe('admin');
    expect(promoted.user.squadIds).toEqual([]);

    // Audit log recorded the update and enforces limit <= 50
    const auditRes = await app.request(
      '/api/v1/audit-logs?category=auth',
      { headers: { Authorization: 'Bearer clerk_admin_1' } },
      env,
    );
    expect(auditRes.status).toBe(200);
    const auditBody = (await auditRes.json()) as { items: Array<{ action: string }>; total: number };
    expect(auditBody.total).toBeGreaterThanOrEqual(1);
    expect(auditBody.items.some((e) => e.action === 'user.updated')).toBe(true);

    const overLimitRes = await app.request(
      '/api/v1/audit-logs?limit=100',
      { headers: { Authorization: 'Bearer clerk_admin_1' } },
      env,
    );
    expect(overLimitRes.status).toBe(400);
  });
});
