import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Bindings } from '../../src/env.js';
import { createApp } from '../../src/index.js';
import { addDays, todayIST } from '../../src/lib/dates.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');

function setupStudentsEnv() {
  const db = new TestD1Database();
  db.exec(mig1);
  db.exec(mig2);
  db.exec(`
    INSERT INTO locations (id, name, area, is_active, created_at, updated_at)
    VALUES ('loc-1', 'Anna Nagar Ground', 'Anna Nagar', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO batches (id, name, location_id, days_json, start_time, end_time, is_active, created_at, updated_at) VALUES
      ('bt-morn', 'Anna Nagar morning', 'loc-1', '["Tue","Thu","Sat"]', '06:00', '07:30', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('bt-eve', 'Anna Nagar evening', 'loc-1', '["Mon","Wed","Fri"]', '16:30', '18:00', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO squads (id, name, age_group, default_batch_id, is_active, created_at, updated_at) VALUES
      ('sq-u14a', 'U14 Academy A', 'U14', 'bt-morn', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('sq-u10a', 'U10 Juniors A', 'U10', 'bt-eve', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES
      ('usr-admin', 'clerk_admin', 'Priya Raghavan', 'priya@academy.invalid', '9840112233', 'admin', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-coach-u14', 'clerk_coach_u14', 'Karthik Subramanian', 'karthik@academy.invalid', '9003145678', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('usr-coach-u10', 'clerk_coach_u10', 'Suresh Babu', 'suresh@academy.invalid', '9500238876', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, created_at, updated_at) VALUES
      ('ca-1', 'usr-coach-u14', 'sq-u14a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('ca-2', 'usr-coach-u10', 'sq-u10a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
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

describe('Students, isolated medical profiles, guardians & enrollment history', () => {
  const dbs: TestD1Database[] = [];
  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
  });

  it('creates students, enforces Coach squad isolation/IDOR protection, and supports enrollment transfers', async () => {
    const { db, env, app } = setupStudentsEnv();
    dbs.push(db);

    // Admin creates a U10-aged player playing up in U14 Academy A
    const createRes = await app.request(
      '/api/v1/students',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Aadhav',
          lastName: 'Fernandes',
          dateOfBirth: '2016-05-10',
          squadId: 'sq-u14a',
          batchId: 'bt-morn',
          preferredPosition: 'Midfielder',
          guardian: {
            name: 'Sudha Fernandes',
            relation: 'Mother',
            phone: '+91 98410 68210',
            email: 'sudha@example.invalid',
          },
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const { player: created } = (await createRes.json()) as {
      player: { id: string; academyCode: string; ageGroup: string; squadId: string };
    };
    expect(created.academyCode).toMatch(/^FAM-\d{4}-/);
    expect(created.ageGroup).toBe('U14');

    // Pagination cap enforced (limit > 50 -> 400)
    const overLimit = await app.request(
      '/api/v1/students?limit=51',
      { headers: { Authorization: 'Bearer clerk_admin' } },
      env,
    );
    expect(overLimit.status).toBe(400);

    // U14 coach sees Aadhav and gets playing-up metadata on profile
    const u14List = await app.request(
      '/api/v1/students',
      { headers: { Authorization: 'Bearer clerk_coach_u14' } },
      env,
    );
    expect(u14List.status).toBe(200);
    expect(((await u14List.json()) as { items: unknown[] }).items).toHaveLength(1);

    const profileRes = await app.request(
      `/api/v1/students/${created.id}`,
      { headers: { Authorization: 'Bearer clerk_coach_u14' } },
      env,
    );
    expect(profileRes.status).toBe(200);
    const profile = (await profileRes.json()) as { eligibleAgeGroup: string; isPlayingUp: boolean };
    expect(profile.eligibleAgeGroup).toBe('U10');
    expect(profile.isPlayingUp).toBe(true);

    // U10 coach is blocked from seeing Aadhav (list empty, direct ID 403, unassigned squad filter 403)
    const u10List = await app.request(
      '/api/v1/students',
      { headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(((await u10List.json()) as { items: unknown[] }).items).toHaveLength(0);

    const u10Idor = await app.request(
      `/api/v1/students/${created.id}`,
      { headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(u10Idor.status).toBe(403);

    const u10FilterIdor = await app.request(
      '/api/v1/students?squadId=sq-u14a',
      { headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(u10FilterIdor.status).toBe(403);

    // Admin transfers Aadhav to sq-u10a -> visibility flips atomically while preserving history
    const transferRes = await app.request(
      `/api/v1/students/${created.id}/enrollments`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          squadId: 'sq-u10a',
          batchId: 'bt-eve',
          effectiveFrom: addDays(todayIST(), 1),
          changeReason: 'Moved to age-appropriate U10 squad',
        }),
      },
      env,
    );
    expect(transferRes.status).toBe(201);

    const u14After = await app.request(
      `/api/v1/students/${created.id}`,
      { headers: { Authorization: 'Bearer clerk_coach_u14' } },
      env,
    );
    expect(u14After.status).toBe(403);

    const u10After = await app.request(
      `/api/v1/students/${created.id}`,
      { headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(u10After.status).toBe(200);
    const u10Profile = (await u10After.json()) as { enrollmentHistory: unknown[] };
    expect(u10Profile.enrollmentHistory).toHaveLength(2);
  });

  it('isolates medical profiles from list endpoints, restricts writes to Admin, and audits every read/write', async () => {
    const { db, env, app } = setupStudentsEnv();
    dbs.push(db);

    const createRes = await app.request(
      '/api/v1/students',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Diya',
          lastName: 'Krishnan',
          dateOfBirth: '2013-08-15',
          squadId: 'sq-u14a',
          batchId: 'bt-morn',
          guardian: { name: 'Kavitha Krishnan', relation: 'Mother', phone: '9840123456' },
        }),
      },
      env,
    );
    const { player } = (await createRes.json()) as { player: { id: string } };

    // Coach cannot update medical info
    const coachPut = await app.request(
      `/api/v1/students/${player.id}/medical`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer clerk_coach_u14', 'Content-Type': 'application/json' },
        body: JSON.stringify({ bloodGroup: 'O+', allergies: 'Peanuts' }),
      },
      env,
    );
    expect(coachPut.status).toBe(403);

    // Admin updates medical info
    const adminPut = await app.request(
      `/api/v1/students/${player.id}/medical`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ bloodGroup: 'O+', allergies: 'Peanuts' }),
      },
      env,
    );
    expect(adminPut.status).toBe(200);

    // Assigned coach can read medical info (audit logged); unassigned coach gets 403
    const assignedRead = await app.request(
      `/api/v1/students/${player.id}/medical`,
      { headers: { Authorization: 'Bearer clerk_coach_u14' } },
      env,
    );
    expect(assignedRead.status).toBe(200);
    expect(((await assignedRead.json()) as { medical: { allergies: string } }).medical.allergies).toBe('Peanuts');

    const unassignedRead = await app.request(
      `/api/v1/students/${player.id}/medical`,
      { headers: { Authorization: 'Bearer clerk_coach_u10' } },
      env,
    );
    expect(unassignedRead.status).toBe(403);

    // Verify list response never leaks medical fields
    const listRes = await app.request('/api/v1/students', { headers: { Authorization: 'Bearer clerk_admin' } }, env);
    const listText = await listRes.text();
    expect(listText).not.toContain('Peanuts');

    // Verify audit logs recorded both medical_updated (without raw allergy text) and medical_viewed
    const logs = db.sqlite
      .prepare("SELECT action, metadata_json FROM audit_logs WHERE entity_id = ? AND action LIKE 'student.medical_%' ORDER BY created_at")
      .all(player.id) as Array<{ action: string; metadata_json: string | null }>;
    expect(logs.map((l) => l.action)).toEqual(['student.medical_updated', 'student.medical_viewed']);
    expect(JSON.stringify(logs)).not.toContain('Peanuts');
  });

  it('supports shared family phone numbers, multi-guardian links, sibling linking, and sole-guardian protection', async () => {
    const { db, env, app } = setupStudentsEnv();
    dbs.push(db);

    const createA = await app.request(
      '/api/v1/students',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Rohan',
          lastName: 'Nair',
          dateOfBirth: '2013-04-01',
          squadId: 'sq-u14a',
          batchId: 'bt-morn',
          guardian: { name: 'Meena Nair', relation: 'Mother', phone: '9840155555' },
        }),
      },
      env,
    );
    const { player: rohan } = (await createA.json()) as { player: { id: string } };

    // Add Father sharing the exact same family mobile number (must create distinct guardian, not merge!)
    const addFather = await app.request(
      `/api/v1/students/${rohan.id}/guardians`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Rajesh Nair',
          phone: '9840155555',
          relation: 'Father',
          isPrimary: false,
        }),
      },
      env,
    );
    expect(addFather.status).toBe(201);

    const guardianSearch = await app.request(
      '/api/v1/guardians?phone=9840155555',
      { headers: { Authorization: 'Bearer clerk_admin' } },
      env,
    );
    expect(guardianSearch.status).toBe(200);
    const { items: sharedGuardians } = (await guardianSearch.json()) as {
      items: Array<{ id: string; name: string }>;
    };
    expect(sharedGuardians.map((g) => g.name).sort()).toEqual(['Meena Nair', 'Rajesh Nair']);

    // Link existing Mother guardian to sibling without duplicating guardian row
    const meena = sharedGuardians.find((g) => g.name === 'Meena Nair')!;
    const createSibling = await app.request(
      '/api/v1/students',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Ananya',
          lastName: 'Nair',
          dateOfBirth: '2016-09-12',
          squadId: 'sq-u10a',
          batchId: 'bt-eve',
          existingGuardianId: meena.id,
          existingGuardianRelation: 'Mother',
        }),
      },
      env,
    );
    expect(createSibling.status).toBe(201);
    const { player: ananya } = (await createSibling.json()) as { player: { id: string } };

    // Unlinking Ananya's sole guardian fails with 422
    const unlinkSole = await app.request(
      `/api/v1/students/${ananya.id}/guardians/${meena.id}`,
      { method: 'DELETE', headers: { Authorization: 'Bearer clerk_admin' } },
      env,
    );
    expect(unlinkSole.status).toBe(422);

    // Soft-archiving student preserves record in DB
    const archiveRes = await app.request(
      `/api/v1/students/${ananya.id}`,
      { method: 'DELETE', headers: { Authorization: 'Bearer clerk_admin' } },
      env,
    );
    expect(archiveRes.status).toBe(204);
    const archivedRow = db.sqlite.prepare('SELECT archived_at, status FROM students WHERE id = ?').get(ananya.id) as {
      archived_at: string | null;
      status: string;
    };
    expect(archivedRow.archived_at).not.toBeNull();
    expect(archivedRow.status).toBe('inactive');
  });
});
