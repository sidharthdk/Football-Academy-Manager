import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Bindings } from '../../src/env.js';
import { createApp } from '../../src/index.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');

function setupTestEnv() {
  const db = new TestD1Database();
  db.exec(mig1);
  db.exec(mig2);
  db.exec(`
    INSERT INTO locations (id, name, area, is_active, created_at, updated_at)
    VALUES ('loc-1', 'Anna Nagar Ground', 'Anna Nagar', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO batches (id, name, location_id, days_json, start_time, end_time, is_active, created_at, updated_at)
    VALUES ('bt-1', 'Anna Nagar morning', 'loc-1', '["Tue","Thu","Sat"]', '06:00', '07:30', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO squads (id, name, age_group, default_batch_id, is_active, created_at, updated_at)
    VALUES ('sq-u14a', 'U14 Academy A', 'U14', 'bt-1', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES
      ('usr-admin', 'clerk_admin_1', 'Priya Raghavan', 'priya@academy.invalid', '9840112233', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-coach', 'clerk_coach_1', 'Karthik Subramanian', 'karthik@academy.invalid', '9003145678', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-inactive', 'clerk_inactive_1', 'Former Coach', 'former@academy.invalid', '9840099999', 'coach', 'deactivated', 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-invited', NULL, 'New Coach', 'invited@academy.invalid', '9840088888', 'coach', 'invited', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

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

  return { db, env };
}

describe('Clerk authentication, instant revocation & webhooks', () => {
  const dbs: TestD1Database[] = [];
  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
  });

  const app = createApp({
    verifyClerkToken: async (token) => {
      if (token === 'invalid') throw new Error('Invalid token');
      return { sub: token };
    },
    verifyClerkWebhook: async (req) => {
      if (req.headers.get('svix-signature') !== 'valid-sig') {
        throw new Error('Bad signature');
      }
      return (await req.json()) as never;
    },
  });

  it('rejects missing or invalid Clerk bearer tokens with 401', async () => {
    const { db, env } = setupTestEnv();
    dbs.push(db);

    const noAuth = await app.request('/api/v1/auth/me', {}, env);
    expect(noAuth.status).toBe(401);

    const badAuth = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer invalid' } },
      env,
    );
    expect(badAuth.status).toBe(401);
  });

  it('rejects unprovisioned or deactivated Clerk accounts immediately with 403', async () => {
    const { db, env } = setupTestEnv();
    dbs.push(db);

    const unprovisioned = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer clerk_stranger' } },
      env,
    );
    expect(unprovisioned.status).toBe(403);
    const body1 = (await unprovisioned.json()) as { error: { code: string } };
    expect(body1.error.code).toBe('ACCOUNT_NOT_PROVISIONED');

    const deactivated = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer clerk_inactive_1' } },
      env,
    );
    expect(deactivated.status).toBe(403);
    const body2 = (await deactivated.json()) as { error: { code: string } };
    expect(body2.error.code).toBe('ACCOUNT_DEACTIVATED');
  });

  it('resolves Admin and Coach roles + squadIds from D1 and enforces RBAC', async () => {
    const { db, env } = setupTestEnv();
    dbs.push(db);

    const coachMe = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer clerk_coach_1' } },
      env,
    );
    expect(coachMe.status).toBe(200);
    const coachJson = (await coachMe.json()) as { user: { role: string; squadIds: string[] } };
    expect(coachJson.user.role).toBe('coach');
    expect(coachJson.user.squadIds).toEqual(['sq-u14a']);

    // Coach cannot access Admin route
    const coachAdminCheck = await app.request(
      '/api/v1/users',
      { headers: { Authorization: 'Bearer clerk_coach_1' } },
      env,
    );
    expect(coachAdminCheck.status).toBe(403);

    // Admin can access Admin route
    const adminCheck = await app.request(
      '/api/v1/users',
      { headers: { Authorization: 'Bearer clerk_admin_1' } },
      env,
    );
    expect(adminCheck.status).toBe(200);
  });

  it('handles Clerk webhooks idempotently, links invited staff, ignores uninvited users, and soft-deactivates deleted users', async () => {
    const { db, env } = setupTestEnv();
    dbs.push(db);

    // 1. Bad signature rejected
    const badSig = await app.request(
      '/api/v1/webhooks/clerk',
      {
        method: 'POST',
        headers: { 'svix-id': 'msg_1', 'svix-signature': 'wrong' },
        body: JSON.stringify({ type: 'user.created', data: { id: 'clerk_new_1' } }),
      },
      env,
    );
    expect(badSig.status).toBe(400);

    // 2. Link invited staff on user.created
    const linkRes = await app.request(
      '/api/v1/webhooks/clerk',
      {
        method: 'POST',
        headers: { 'svix-id': 'msg_2', 'svix-signature': 'valid-sig', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'user.created',
          data: {
            id: 'clerk_invited_1',
            primary_email_address_id: 'em_1',
            email_addresses: [{ id: 'em_1', email_address: 'invited@academy.invalid', verification: { status: 'verified' } }],
          },
        }),
      },
      env,
    );
    expect(linkRes.status).toBe(200);
    expect(await linkRes.json()).toEqual({ ok: true, linked: true });

    // Duplicate delivery is idempotent
    const dupRes = await app.request(
      '/api/v1/webhooks/clerk',
      {
        method: 'POST',
        headers: { 'svix-id': 'msg_2', 'svix-signature': 'valid-sig', 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'user.created', data: { id: 'clerk_invited_1' } }),
      },
      env,
    );
    expect(dupRes.status).toBe(200);
    expect(await dupRes.json()).toEqual({ ok: true, duplicate: true });

    // 3. Uninvited signup is NOT provisioned
    const uninvitedRes = await app.request(
      '/api/v1/webhooks/clerk',
      {
        method: 'POST',
        headers: { 'svix-id': 'msg_3', 'svix-signature': 'valid-sig', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'user.created',
          data: {
            id: 'clerk_uninvited_99',
            primary_email_address_id: 'em_99',
            email_addresses: [{ id: 'em_99', email_address: 'random@example.com', verification: { status: 'verified' } }],
          },
        }),
      },
      env,
    );
    expect(uninvitedRes.status).toBe(200);
    expect(await uninvitedRes.json()).toEqual({ ok: true, linked: false });

    // 4. Deleting Clerk user soft-deactivates without deleting D1 row
    const delRes = await app.request(
      '/api/v1/webhooks/clerk',
      {
        method: 'POST',
        headers: { 'svix-id': 'msg_4', 'svix-signature': 'valid-sig', 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'user.deleted', data: { id: 'clerk_invited_1' } }),
      },
      env,
    );
    expect(delRes.status).toBe(200);

    const row = db.sqlite
      .prepare("SELECT status, is_active FROM users WHERE id = 'usr-invited'")
      .get() as { status: string; is_active: number };
    expect(row).toEqual({ status: 'deactivated', is_active: 0 });
  });

  it('handles CORS preflight for allowed FRONTEND_ORIGIN only', async () => {
    const { db, env } = setupTestEnv();
    dbs.push(db);

    const allowedPreflight = await app.request(
      '/api/v1/auth/me',
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:5173',
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'Authorization, Content-Type',
        },
      },
      env,
    );
    expect(allowedPreflight.status).toBe(204);
    expect(allowedPreflight.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');

    const untrustedPreflight = await app.request(
      '/api/v1/auth/me',
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil.example',
          'Access-Control-Request-Method': 'GET',
        },
      },
      env,
    );
    expect(untrustedPreflight.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('allows dev:dev_clerk_* bearer tokens ONLY when APP_ENV=development and DEV_LOCAL_AUTH=true', async () => {
    const { db, env } = setupTestEnv();
    dbs.push(db);

    db.exec(`
      INSERT INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES
        ('usr-dev-admin', 'dev_clerk_stf-01', 'Dev Admin', 'devadmin@academy.invalid', '9840112299', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);

    const defaultApp = createApp();

    // Rejected when DEV_LOCAL_AUTH is unset
    const noFlag = await defaultApp.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer dev:dev_clerk_stf-01' } },
      env,
    );
    expect(noFlag.status).toBe(401);

    // Allowed when APP_ENV='development' and DEV_LOCAL_AUTH='true'
    const devEnv: Bindings = { ...env, DEV_LOCAL_AUTH: 'true' };
    const devOk = await defaultApp.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer dev:dev_clerk_stf-01' } },
      devEnv,
    );
    expect(devOk.status).toBe(200);
    const devJson = (await devOk.json()) as { user: { id: string; role: string } };
    expect(devJson.user.id).toBe('usr-dev-admin');
    expect(devJson.user.role).toBe('admin');

    // Rejected when APP_ENV is staging or production, even if DEV_LOCAL_AUTH='true'
    const prodRejected = await defaultApp.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer dev:dev_clerk_stf-01' } },
      { ...devEnv, APP_ENV: 'production' },
    );
    expect(prodRejected.status).toBe(401);

    const stagingRejected = await defaultApp.request(
      '/api/v1/auth/me',
      { headers: { Authorization: 'Bearer dev:dev_clerk_stf-01' } },
      { ...devEnv, APP_ENV: 'staging' },
    );
    expect(stagingRejected.status).toBe(401);
  });
});
