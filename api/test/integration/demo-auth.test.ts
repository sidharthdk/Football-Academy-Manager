import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Bindings } from '../../src/env.js';
import { createApp } from '../../src/index.js';
import { resetDemoRateLimiterForTest, signDemoSessionToken } from '../../src/lib/demoAuth.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');

const DEMO_SECRET = 'staging-demo-secret-key-at-least-32-chars-long!';

function setupStagingDemoEnv(overrides: Partial<Bindings> = {}) {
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
      ('sq-u12g', 'U12 Girls', 'U12', 'bt-1', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES
      ('stf-01', 'dev_clerk_stf-01', 'Priya Raghavan', 'priya@test.academy.invalid', '9840112233', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('stf-02', 'dev_clerk_stf-02', 'Arun Venkatesh', 'arun@test.academy.invalid', '9444053120', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('stf-03', 'dev_clerk_stf-03', 'Karthik Subramanian', 'karthik@test.academy.invalid', '9003145678', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('stf-04', 'dev_clerk_stf-04', 'Divya Krishnan', 'divya@test.academy.invalid', '9176022841', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, created_at, updated_at) VALUES
      ('ca-1', 'stf-03', 'sq-u14a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('ca-2', 'stf-04', 'sq-u12g', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
  `);

  const env: Bindings = {
    DB: db.asD1(),
    APP_ENV: 'staging',
    FRONTEND_ORIGIN: 'https://fam-demo.pages.dev',
    DEMO_AUTH_ENABLED: 'true',
    DEMO_SESSION_SECRET: DEMO_SECRET,
    ...overrides,
  };

  return { db, env };
}

describe('Staging-only demo authentication', () => {
  const dbs: TestD1Database[] = [];
  const app = createApp();

  beforeEach(() => {
    resetDemoRateLimiterForTest();
  });

  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
  });

  it('issues signed short-lived demo sessions only for predefined Admin and Coach accounts and enforces D1 RBAC', async () => {
    const { db, env } = setupStagingDemoEnv();
    dbs.push(db);

    const accountsRes = await app.request('/api/v1/demo-auth/accounts', {}, env);
    expect(accountsRes.status).toBe(200);
    const accountsJson = (await accountsRes.json()) as {
      accounts: Array<{ id: string; name: string; role: string; squadNames: string[] }>;
    };
    expect(accountsJson.accounts.map((a) => a.id)).toEqual(['stf-01', 'stf-03', 'stf-04']);

    for (const [accountId, expectedRole, expectedSquads] of [
      ['stf-01', 'admin', []],
      ['stf-03', 'coach', ['sq-u14a']],
      ['stf-04', 'coach', ['sq-u12g']],
    ] as const) {
      const loginRes = await app.request(
        '/api/v1/demo-auth/session',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: env.FRONTEND_ORIGIN },
          body: JSON.stringify({ accountId }),
        },
        env,
      );
      expect(loginRes.status).toBe(201);
      const loginJson = (await loginRes.json()) as {
        token: string;
        expiresAt: string;
        user: { id: string; role: string; squadIds: string[] };
      };
      expect(loginJson.token.startsWith('demo.')).toBe(true);
      expect(loginJson.user.role).toBe(expectedRole);
      expect(loginJson.user.squadIds).toEqual([...expectedSquads]);

      const meRes = await app.request(
        '/api/v1/auth/me',
        { headers: { Authorization: `Bearer ${loginJson.token}` } },
        env,
      );
      expect(meRes.status).toBe(200);
      const meJson = (await meRes.json()) as { user: { id: string; role: string; squadIds: string[] } };
      expect(meJson.user.id).toBe(accountId);
      expect(meJson.user.role).toBe(expectedRole);
      expect(meJson.user.squadIds).toEqual([...expectedSquads]);
    }

    // Coach Karthik cannot access Admin-only routes or Divya's squad
    const coachLogin = await app.request(
      '/api/v1/demo-auth/session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: env.FRONTEND_ORIGIN },
        body: JSON.stringify({ accountId: 'stf-03' }),
      },
      env,
    );
    const { token: karthikToken } = (await coachLogin.json()) as { token: string };

    const adminRouteAttempt = await app.request(
      '/api/v1/users',
      { headers: { Authorization: `Bearer ${karthikToken}` } },
      env,
    );
    expect(adminRouteAttempt.status).toBe(403);

    const otherSquadAttempt = await app.request(
      '/api/v1/students?squadId=sq-u12g',
      { headers: { Authorization: `Bearer ${karthikToken}` } },
      env,
    );
    expect(otherSquadAttempt.status).toBe(403);
  });

  it('rejects arbitrary accounts, Founder accounts, and role escalation fields in payload', async () => {
    const { db, env } = setupStagingDemoEnv();
    dbs.push(db);

    for (const badBody of [
      { accountId: 'stf-02' },
      { accountId: 'founder-01' },
      { accountId: 'dev_clerk_stf-09' },
      { accountId: 'stf-03', role: 'admin' },
      { accountId: 'stf-03', squadIds: ['sq-u12g'] },
    ]) {
      const res = await app.request(
        '/api/v1/demo-auth/session',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: env.FRONTEND_ORIGIN },
          body: JSON.stringify(badBody),
        },
        env,
      );
      expect(res.status).toBe(400);
    }
  });

  it('rejects forged, tampered, wrong-secret, and expired demo tokens', async () => {
    const { db, env } = setupStagingDemoEnv();
    dbs.push(db);

    const { token } = await signDemoSessionToken(
      { sub: 'dev_clerk_stf-01', uid: 'stf-01' },
      DEMO_SECRET,
    );
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.tamperedSig`;

    const badSigRes = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: `Bearer ${tampered}` } },
      env,
    );
    expect(badSigRes.status).toBe(401);

    const wrongSecretToken = (
      await signDemoSessionToken(
        { sub: 'dev_clerk_stf-01', uid: 'stf-01' },
        'different-secret-key-at-least-32-characters!',
      )
    ).token;
    const wrongSecretRes = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: `Bearer ${wrongSecretToken}` } },
      env,
    );
    expect(wrongSecretRes.status).toBe(401);

    const expiredToken = (
      await signDemoSessionToken(
        { sub: 'dev_clerk_stf-01', uid: 'stf-01' },
        DEMO_SECRET,
        Math.floor(Date.now() / 1000) - 8000,
      )
    ).token;
    const expiredRes = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: `Bearer ${expiredToken}` } },
      env,
    );
    expect(expiredRes.status).toBe(401);
  });

  it('rate-limits excessive demo session issuance requests with 429', async () => {
    const { db, env } = setupStagingDemoEnv();
    dbs.push(db);

    for (let i = 0; i < 20; i++) {
      const ok = await app.request(
        '/api/v1/demo-auth/session',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: env.FRONTEND_ORIGIN,
            'CF-Connecting-IP': '203.0.113.50',
          },
          body: JSON.stringify({ accountId: 'stf-01' }),
        },
        env,
      );
      expect(ok.status).toBe(201);
    }

    const blocked = await app.request(
      '/api/v1/demo-auth/session',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: env.FRONTEND_ORIGIN,
          'CF-Connecting-IP': '203.0.113.50',
        },
        body: JSON.stringify({ accountId: 'stf-01' }),
      },
      env,
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
  });

  it('unconditionally rejects demo endpoints and demo tokens when APP_ENV is production', async () => {
    const { db, env } = setupStagingDemoEnv({
      APP_ENV: 'production',
      DEMO_AUTH_ENABLED: 'true',
      DEMO_SESSION_SECRET: DEMO_SECRET,
      CLERK_SECRET_KEY: 'sk_live_mock',
    });
    dbs.push(db);

    const accountsRes = await app.request('/api/v1/demo-auth/accounts', {}, env);
    expect(accountsRes.status).toBe(403);

    const sessionRes = await app.request(
      '/api/v1/demo-auth/session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: env.FRONTEND_ORIGIN },
        body: JSON.stringify({ accountId: 'stf-01' }),
      },
      env,
    );
    expect(sessionRes.status).toBe(403);

    const { token } = await signDemoSessionToken(
      { sub: 'dev_clerk_stf-01', uid: 'stf-01' },
      DEMO_SECRET,
    );
    const meRes = await app.request(
      '/api/v1/auth/me',
      { headers: { Authorization: `Bearer ${token}` } },
      env,
    );
    expect(meRes.status).toBe(401);
  });
});
