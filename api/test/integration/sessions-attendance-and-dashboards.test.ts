import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Bindings } from '../../src/env.js';
import { createApp } from '../../src/index.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');

function setupSessionsEnv() {
  const db = new TestD1Database();
  db.exec(mig1);
  db.exec(mig2);
  db.exec(`
    INSERT INTO locations (id, name, area, is_active, created_at, updated_at)
    VALUES ('loc-1', 'Anna Nagar Ground', 'Anna Nagar', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO batches (id, name, location_id, days_json, start_time, end_time, is_active, created_at, updated_at) VALUES
      ('bt-tue', 'Anna Nagar Tue/Thu', 'loc-1', '["Tue","Thu"]', '06:00', '07:30', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('bt-mon', 'Anna Nagar Mon/Wed', 'loc-1', '["Mon","Wed"]', '16:30', '18:00', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO squads (id, name, age_group, default_batch_id, is_active, created_at, updated_at) VALUES
      ('sq-u14a', 'U14 Academy A', 'U14', 'bt-tue', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('sq-u10a', 'U10 Juniors A', 'U10', 'bt-mon', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES
      ('usr-admin', 'clerk_admin', 'Priya Raghavan', 'priya@academy.invalid', '9840112233', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-coach-u14', 'clerk_coach_u14', 'Karthik Subramanian', 'karthik@academy.invalid', '9003145678', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-coach-u10', 'clerk_coach_u10', 'Suresh Babu', 'suresh@academy.invalid', '9500238876', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, created_at, updated_at) VALUES
      ('ca-1', 'usr-coach-u14', 'sq-u14a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('ca-2', 'usr-coach-u10', 'sq-u10a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO students (id, academy_code, first_name, last_name, date_of_birth, status, registration_status, joined_on, created_at, updated_at) VALUES
      ('stu-1', 'FAM-2026-0001', 'Aditya', 'Jain', '2013-02-10', 'active', 'complete', '2026-01-10', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('stu-2', 'FAM-2026-0002', 'Vikram', 'Nair', '2017-03-15', 'active', 'fee-pending', '2026-01-10', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    INSERT INTO guardians (id, name, phone, created_at, updated_at) VALUES
      ('grd-1', 'Bhuvana Jain', '9840100001', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('grd-2', 'Ravi Nair', '9840100002', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    INSERT INTO student_guardians (student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at) VALUES
      ('stu-1', 'grd-1', 'Mother', 1, 1, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('stu-2', 'grd-2', 'Father', 1, 1, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    INSERT INTO student_enrollments (id, student_id, squad_id, batch_id, effective_from, created_at, updated_at) VALUES
      ('enr-1', 'stu-1', 'sq-u14a', 'bt-tue', '2026-01-10', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('enr-2', 'stu-2', 'sq-u10a', 'bt-mon', '2026-01-10', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    -- Fee charge in paise (₹3,800 = 380,000 paise, ₹1,000 paid = 100,000 paise -> balance ₹2,800)
    INSERT INTO fee_charges (id, student_id, category_id, period_label, amount_paise, discount_paise, paid_paise, due_date, status, created_by_user_id, created_at, updated_at)
    VALUES ('fee-1', 'stu-2', 'fcat-monthly', 'December 2026', 380000, 0, 100000, '2026-12-10', 'partial', 'usr-admin', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
  `);

  const env: Bindings = {
    DB: db.asD1(),
    APP_ENV: 'development',
    FRONTEND_ORIGIN: 'http://localhost:5173',
    CLERK_SECRET_KEY: 'sk_test_mock',
    CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_test_mock',
  };

  const app = createApp({
    verifyClerkToken: async (token) => ({ sub: token }),
  });

  return { db, env, app };
}

describe('Structure, sessions, attendance marking, cancellation & dashboards', () => {
  const dbs: TestD1Database[] = [];
  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
  });

  it('serves ReferenceData and enforces Coach squad scoping on /squads', async () => {
    const { db, env, app } = setupSessionsEnv();
    dbs.push(db);

    const adminRef = await app.request('/api/v1/reference', { headers: { Authorization: 'Bearer clerk_admin' } }, env);
    expect(adminRef.status).toBe(200);
    const adminBody = (await adminRef.json()) as { squads: unknown[]; batches: unknown[]; locations: unknown[] };
    expect(adminBody.squads).toHaveLength(2);
    expect(adminBody.batches).toHaveLength(2);
    expect(adminBody.locations).toHaveLength(1);

    const coachRef = await app.request('/api/v1/reference', { headers: { Authorization: 'Bearer clerk_coach_u14' } }, env);
    const coachBody = (await coachRef.json()) as { squads: Array<{ id: string }> };
    expect(coachBody.squads.map((s) => s.id)).toEqual(['sq-u14a']);
  });

  it('generates sessions idempotently, marks attendance, blocks cancelled marking, and enforces Coach isolation', async () => {
    const { db, env, app } = setupSessionsEnv();
    dbs.push(db);

    // 2026-12-15 is a Tuesday -> sq-u14a (bt-tue) matches; 2026-12-14 is Monday -> sq-u10a (bt-mon) matches
    const gen1 = await app.request(
      '/api/v1/sessions/generate',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromDate: '2026-12-14', toDate: '2026-12-15' }),
      },
      env,
    );
    expect(gen1.status).toBe(201);
    expect(await gen1.json()).toEqual({ created: 2, skipped: 0 });

    const gen2 = await app.request(
      '/api/v1/sessions/generate',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromDate: '2026-12-14', toDate: '2026-12-15' }),
      },
      env,
    );
    expect(await gen2.json()).toEqual({ created: 0, skipped: 2 });

    const u14SessionId = 'ses-2026-12-15-sq-u14a';
    const u10SessionId = 'ses-2026-12-14-sq-u10a';

    // U10 coach cannot open or mark U14 session
    const idorDetail = await app.request(
      `/api/v1/sessions/${u14SessionId}`,
      { headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(idorDetail.status).toBe(403);

    // Rejects non-roster student
    const badRoster = await app.request(
      `/api/v1/sessions/${u14SessionId}/attendance`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer clerk_coach_u14', 'Content-Type': 'application/json' },
        body: JSON.stringify({ attendance: { 'stu-2': 'present' } }),
      },
      env,
    );
    expect(badRoster.status).toBe(400);

    // U14 coach marks stu-1 as present -> session becomes 'completed'
    const saveRes = await app.request(
      `/api/v1/sessions/${u14SessionId}/attendance`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer clerk_coach_u14', 'Content-Type': 'application/json' },
        body: JSON.stringify({ attendance: { 'stu-1': 'present' } }),
      },
      env,
    );
    expect(saveRes.status).toBe(200);
    const saved = (await saveRes.json()) as { status: string; markedCount: number; attendedCount: number };
    expect(saved.status).toBe('completed');
    expect(saved.markedCount).toBe(1);
    expect(saved.attendedCount).toBe(1);

    // Cancel U10 session (blank reason rejected; valid reason succeeds; marking cancelled fails with 422)
    const badCancel = await app.request(
      `/api/v1/sessions/${u10SessionId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_coach_u10', 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: '  ' }),
      },
      env,
    );
    expect(badCancel.status).toBe(400);

    const cancelOk = await app.request(
      `/api/v1/sessions/${u10SessionId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_coach_u10', 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Heavy rain at Anna Nagar' }),
      },
      env,
    );
    expect(cancelOk.status).toBe(200);

    const markCancelled = await app.request(
      `/api/v1/sessions/${u10SessionId}/attendance`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer clerk_coach_u10', 'Content-Type': 'application/json' },
        body: JSON.stringify({ attendance: { 'stu-2': 'present' } }),
      },
      env,
    );
    expect(markCancelled.status).toBe(422);

    const restoreOk = await app.request(
      `/api/v1/sessions/${u10SessionId}/restore`,
      { method: 'POST', headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(restoreOk.status).toBe(200);
    expect(((await restoreOk.json()) as { session: { status: string } }).session.status).toBe('scheduled');
  });

  it('serves Admin & Coach dashboards with paise->INR conversion and ignores spoofed coachId from Coach', async () => {
    const { db, env, app } = setupSessionsEnv();
    dbs.push(db);

    // Coach cannot access Admin dashboard
    const coachAdminDash = await app.request(
      '/api/v1/dashboard/admin?date=2026-12-15',
      { headers: { Authorization: 'Bearer clerk_coach_u14' } },
      env,
    );
    expect(coachAdminDash.status).toBe(403);

    // Admin dashboard converts 280,000 paise balance -> ₹2,800
    const adminDash = await app.request(
      '/api/v1/dashboard/admin?date=2026-12-15',
      { headers: { Authorization: 'Bearer clerk_admin' } },
      env,
    );
    expect(adminDash.status).toBe(200);
    const adminBody = (await adminDash.json()) as {
      totals: { activePlayers: number };
      feeFollowUps: { overdueAmount: number; overdue: Array<{ amount: number }> };
    };
    expect(adminBody.totals.activePlayers).toBe(2);
    expect(adminBody.feeFollowUps.overdueAmount).toBe(2800);
    expect(adminBody.feeFollowUps.overdue[0]?.amount).toBe(2800);

    // Coach passing ?coachId=usr-coach-u10 still gets their OWN dashboard (usr-coach-u14)
    const coachDash = await app.request(
      '/api/v1/dashboard/coach?date=2026-12-15&coachId=usr-coach-u10',
      { headers: { Authorization: 'Bearer clerk_coach_u14' } },
      env,
    );
    expect(coachDash.status).toBe(200);
    const coachBody = (await coachDash.json()) as { coach: { id: string }; squads: Array<{ id: string }> };
    expect(coachBody.coach.id).toBe('usr-coach-u14');
    expect(coachBody.squads.map((s) => s.id)).toEqual(['sq-u14a']);
  });
});
