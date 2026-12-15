import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Bindings } from '../../src/env.js';
import { createApp } from '../../src/index.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');
const mig3 = readFileSync(path.resolve(process.cwd(), 'migrations/0003_message_templates_defaults.sql'), 'utf8');

function setupB5Env() {
  const db = new TestD1Database();
  db.exec(mig1);
  db.exec(mig2);
  db.exec(mig3);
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
      ('usr-coach-u14', 'clerk_coach_u14', 'Karthik Subramanian', 'karthik@academy.invalid', '9003145678', 'coach', 'active', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, created_at, updated_at)
    VALUES ('ca-1', 'usr-coach-u14', 'sq-u14a', 'lead', '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

    INSERT INTO students (id, academy_code, first_name, last_name, date_of_birth, status, registration_status, joined_on, created_at, updated_at) VALUES
      ('stu-u14', 'FAM-2026-0001-U14A', 'Arjun', 'Ramesh', '2013-04-10', 'active', 'complete', '2026-01-10', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('stu-u10', 'FAM-2026-0002-U10A', 'Kabir', 'Nair', '2017-05-12', 'active', 'complete', '2026-01-10', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    INSERT INTO guardians (id, name, phone, email, created_at, updated_at) VALUES
      ('grd-u14', 'Senthil Ramesh', '9840100001', 'senthil@example.com', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('grd-u10', 'Meera Nair', '9840100002', 'meera@example.com', '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    INSERT INTO student_guardians (student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at) VALUES
      ('stu-u14', 'grd-u14', 'Father', 1, 1, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('stu-u10', 'grd-u10', 'Mother', 1, 1, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');

    INSERT INTO student_enrollments (id, student_id, squad_id, batch_id, effective_from, effective_to, created_at, updated_at) VALUES
      ('enr-u14', 'stu-u14', 'sq-u14a', 'bt-morn', '2026-01-10', NULL, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
      ('enr-u10', 'stu-u10', 'sq-u10a', 'bt-eve', '2026-01-10', NULL, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z');
  `);

  const env: Bindings = {
    DB: db.asD1(),
    APP_ENV: 'development',
    FRONTEND_ORIGIN: 'http://localhost:5173',
    CLERK_SECRET_KEY: 'sk_test_mock',
    CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_test_mock',
  };

  const app = createApp({ verifyClerkToken: async (token) => ({ sub: token }) });
  return { db, env, app };
}

const adminHeaders = { Authorization: 'Bearer clerk_admin', 'Content-Type': 'application/json' };
const coachHeaders = { Authorization: 'Bearer clerk_coach_u14', 'Content-Type': 'application/json' };

describe('Milestone B5 Operational Modules', () => {
  const dbs: TestD1Database[] = [];
  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
  });

  it('Enquiries & Trials: Admin creates enquiry, books trial, converts atomically to player, and blocks Coach', async () => {
    const { db, env, app } = setupB5Env();
    dbs.push(db);

    const coachDeny = await app.request('/api/v1/enquiries', { headers: coachHeaders }, env);
    expect(coachDeny.status).toBe(403);

    const createEnq = await app.request(
      '/api/v1/enquiries',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          childName: 'Rohan Kumar',
          guardianName: 'Prakash Kumar',
          phone: '9840155501',
          ageGroup: 'U14',
          source: 'Website',
          followUpDue: '2026-12-20',
        }),
      },
      env,
    );
    expect(createEnq.status).toBe(201);
    const { enquiry } = (await createEnq.json()) as { enquiry: { id: string } };

    const bookTrial = await app.request(
      '/api/v1/trials',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          enquiryId: enquiry.id,
          locationId: 'loc-1',
          squadId: 'sq-u14a',
          date: '2026-12-18',
          time: '06:30',
        }),
      },
      env,
    );
    expect(bookTrial.status).toBe(201);

    const convertRes = await app.request(
      `/api/v1/enquiries/${enquiry.id}/convert`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          firstName: 'Rohan',
          lastName: 'Kumar',
          dateOfBirth: '2013-02-14',
          squadId: 'sq-u14a',
          batchId: 'bt-morn',
          guardianRelation: 'Father',
        }),
      },
      env,
    );
    expect(convertRes.status).toBe(201);
    const convJson = (await convertRes.json()) as { player: { academyCode: string }; enquiry: { status: string } };
    expect(convJson.player.academyCode).toMatch(/^FAM-/);
    expect(convJson.enquiry.status).toBe('converted');

    const dupConvert = await app.request(
      `/api/v1/enquiries/${enquiry.id}/convert`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          firstName: 'Rohan',
          lastName: 'Kumar',
          dateOfBirth: '2013-02-14',
          squadId: 'sq-u14a',
          batchId: 'bt-morn',
          guardianRelation: 'Father',
        }),
      },
      env,
    );
    expect(dupConvert.status).toBe(409);
  });

  it('Fees & Payments: prevents concurrent overpayment via HTTP, supports idempotency & voiding, blocks Coach', async () => {
    const { db, env, app } = setupB5Env();
    dbs.push(db);

    const coachDeny = await app.request('/api/v1/fees/charges', { headers: coachHeaders }, env);
    expect(coachDeny.status).toBe(403);

    const chargeRes = await app.request(
      '/api/v1/fees/charges',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          studentId: 'stu-u14',
          categoryId: 'fcat-monthly',
          periodLabel: 'December 2026',
          amountPaise: 500000,
          discountPaise: 0,
          dueDate: '2026-12-05',
        }),
      },
      env,
    );
    expect(chargeRes.status).toBe(201);
    const { charge } = (await chargeRes.json()) as { charge: { id: string } };

    // Fire two concurrent ₹4,000 (400,000 paise) payments against a ₹5,000 charge
    const [p1, p2] = await Promise.all([
      app.request(
        `/api/v1/fees/charges/${charge.id}/payments`,
        {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            amountPaise: 400000,
            paymentDate: '2026-12-15',
            paymentMethod: 'upi',
            idempotencyKey: 'idem-concurrent-1',
          }),
        },
        env,
      ),
      app.request(
        `/api/v1/fees/charges/${charge.id}/payments`,
        {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            amountPaise: 400000,
            paymentDate: '2026-12-15',
            paymentMethod: 'upi',
            idempotencyKey: 'idem-concurrent-2',
          }),
        },
        env,
      ),
    ]);

    const statuses = [p1.status, p2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const winningBody = (p1.status === 201 ? await p1.json() : await p2.json()) as {
      payment: { id: string; idempotencyKey: string };
      charge: { paidPaise: number; balancePaise: number; status: string };
    };
    expect(winningBody.charge.paidPaise).toBe(400000);
    expect(winningBody.charge.balancePaise).toBe(100000);
    expect(winningBody.charge.status).toBe('partial');

    // Idempotent replay with same key returns 200 without double-charging
    const replay = await app.request(
      `/api/v1/fees/charges/${charge.id}/payments`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          amountPaise: 400000,
          paymentDate: '2026-12-15',
          paymentMethod: 'upi',
          idempotencyKey: winningBody.payment.idempotencyKey,
        }),
      },
      env,
    );
    expect(replay.status).toBe(200);

    // Voiding payment recalculates fee_charge balance back to 500,000 paise unpaid
    const voidRes = await app.request(
      `/api/v1/fees/payments/${winningBody.payment.id}/void`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ reason: 'Reversed UPI transaction' }),
      },
      env,
    );
    expect(voidRes.status).toBe(200);
    const voidJson = (await voidRes.json()) as { charge: { paidPaise: number; balancePaise: number; status: string } };
    expect(voidJson.charge.paidPaise).toBe(0);
    expect(voidJson.charge.balancePaise).toBe(500000);
    expect(voidJson.charge.status).toBe('unpaid');
  });

  it('Forms & Consents: creates SHA-256 token-gated public link, allows public guardian grant once, supports withdrawal', async () => {
    const { db, env, app } = setupB5Env();
    dbs.push(db);

    const createRes = await app.request(
      '/api/v1/consents',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ studentId: 'stu-u14', templateId: 'ctpl-travel-2026-v1', expiresInDays: 14 }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const { record, sharePath } = (await createRes.json()) as { record: { id: string }; sharePath: string };
    const token = sharePath.replace('/consent/', '');

    // Raw token is NOT stored in consent_records
    const dbRow = db.sqlite.prepare('SELECT token_hash FROM consent_records WHERE id = ?1').get(record.id) as { token_hash: string };
    expect(dbRow.token_hash).not.toBe(token);
    expect(dbRow.token_hash).toHaveLength(64);

    // Public unauthenticated GET works
    const pubGet = await app.request(`/api/v1/public/consents/${token}`, {}, env);
    expect(pubGet.status).toBe(200);
    const pubJson = (await pubGet.json()) as { consent: { playerFirstName: string; status: string } };
    expect(pubJson.consent.playerFirstName).toBe('Arjun');
    expect(pubJson.consent.status).toBe('pending');

    // Public submit grants consent
    const pubSubmit = await app.request(
      `/api/v1/public/consents/${token}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: 'granted',
          explicitChoices: { tournament_participation: true },
          signerName: 'Senthil Ramesh',
          guardianRelation: 'Father',
          signerPhone: '9840100001',
        }),
      },
      env,
    );
    expect(pubSubmit.status).toBe(200);

    // Duplicate submission rejected
    const dupSubmit = await app.request(
      `/api/v1/public/consents/${token}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: 'granted',
          explicitChoices: { tournament_participation: true },
          signerName: 'Senthil Ramesh',
          guardianRelation: 'Father',
          signerPhone: '9840100001',
        }),
      },
      env,
    );
    expect(dupSubmit.status).toBe(409);

    // Admin withdrawal adds withdrawn event
    const withdrawRes = await app.request(
      `/api/v1/consents/${record.id}/withdraw`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ reason: 'Guardian withdrew travel permission' }),
      },
      env,
    );
    expect(withdrawRes.status).toBe(200);
    const eventsRes = await app.request(`/api/v1/consents/${record.id}/events`, { headers: adminHeaders }, env);
    const eventsJson = (await eventsRes.json()) as { events: Array<{ eventType: string }> };
    expect(eventsJson.events.map((e) => e.eventType)).toEqual(['withdrawn', 'granted', 'viewed', 'sent']);
  });

  it('Assessments, Communications & Extended Tournaments enforce Coach squad scope and role rules', async () => {
    const { db, env, app } = setupB5Env();
    dbs.push(db);

    // 1. Assessments: Coach can assess U14 player, denied on U10 player
    const okAssess = await app.request(
      '/api/v1/assessments',
      {
        method: 'POST',
        headers: coachHeaders,
        body: JSON.stringify({
          studentId: 'stu-u14',
          termLabel: 'Term 2 · 2026',
          assessedOn: '2026-12-15',
          technicalScore: 4,
          tacticalScore: 4,
          physicalScore: 3,
          attitudeScore: 5,
          strengths: 'Strong first touch',
        }),
      },
      env,
    );
    expect(okAssess.status).toBe(201);

    const denyAssess = await app.request(
      '/api/v1/assessments',
      {
        method: 'POST',
        headers: coachHeaders,
        body: JSON.stringify({
          studentId: 'stu-u10',
          termLabel: 'Term 2 · 2026',
          assessedOn: '2026-12-15',
          technicalScore: 4,
        }),
      },
      env,
    );
    expect(denyAssess.status).toBe(403);

    // 2. Communications: Coach only sees 'both' templates and cannot message U10 squad or use Admin template
    const coachTpls = await app.request('/api/v1/communications/templates', { headers: coachHeaders }, env);
    const coachTplsJson = (await coachTpls.json()) as { items: Array<{ allowedRoles: string }> };
    expect(coachTplsJson.items.every((t) => t.allowedRoles === 'both')).toBe(true);

    const coachAdminTplDeny = await app.request(
      '/api/v1/communications/send',
      {
        method: 'POST',
        headers: coachHeaders,
        body: JSON.stringify({
          channel: 'whatsapp',
          templateId: 'mtpl-fee-rem',
          squadId: 'sq-u14a',
          body: 'Test fee notice',
        }),
      },
      env,
    );
    expect(coachAdminTplDeny.status).toBe(403);

    const coachSendOk = await app.request(
      '/api/v1/communications/send',
      {
        method: 'POST',
        headers: coachHeaders,
        body: JSON.stringify({
          channel: 'whatsapp',
          templateId: 'mtpl-session-rem',
          squadId: 'sq-u14a',
          body: 'Bring shin guards tomorrow.',
        }),
      },
      env,
    );
    expect(coachSendOk.status).toBe(201);

    // 3. Extended Tournaments: Admin creates tournament & match; Coach updates assigned squad roster only
    const trnRes = await app.request(
      '/api/v1/tournaments',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          name: 'Chennai Winter Cup',
          startDate: '2026-12-20',
          endDate: '2026-12-21',
          venue: 'Nehru Park',
          defaultReportingTime: '07:15',
          kitRequirements: 'Navy home kit',
          organizerName: 'TNFA Desk',
          organizerPhone: '9840000011',
          squadIds: ['sq-u14a', 'sq-u10a'],
        }),
      },
      env,
    );
    expect(trnRes.status).toBe(201);
    const { tournament } = (await trnRes.json()) as { tournament: { id: string } };

    const matchRes = await app.request(
      `/api/v1/tournaments/${tournament.id}/matches`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          squadId: 'sq-u14a',
          matchDate: '2026-12-20',
          reportingTime: '07:00',
          kickoffTime: '08:00',
          opponentName: 'Madras United U14',
          pitchName: 'Pitch 1',
          matchFormat: '11v11',
        }),
      },
      env,
    );
    expect(matchRes.status).toBe(201);

    const coachUpdateU14 = await app.request(
      `/api/v1/tournaments/${tournament.id}/participants`,
      {
        method: 'PUT',
        headers: coachHeaders,
        body: JSON.stringify({
          squadId: 'sq-u14a',
          entries: [{ studentId: 'stu-u14', availability: 'confirmed', kitConfirmed: true }],
        }),
      },
      env,
    );
    expect(coachUpdateU14.status).toBe(200);

    const coachDenyU10 = await app.request(
      `/api/v1/tournaments/${tournament.id}/participants`,
      {
        method: 'PUT',
        headers: coachHeaders,
        body: JSON.stringify({
          squadId: 'sq-u10a',
          entries: [{ studentId: 'stu-u10', availability: 'confirmed', kitConfirmed: true }],
        }),
      },
      env,
    );
    expect(coachDenyU10.status).toBe(403);
  });
});
