import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { exportAcademyBundle } from '../../scripts/export-academy-bundle.js';
import { assertNonProduction, buildDevSeedSql } from '../../scripts/seed-dev.js';
import { verifySqlDump } from '../../scripts/verify-backup.js';
import { TestD1Database } from '../helpers/d1-sqlite.js';

const mig1 = readFileSync(path.resolve(process.cwd(), 'migrations/0001_initial_schema.sql'), 'utf8');
const mig2 = readFileSync(path.resolve(process.cwd(), 'migrations/0002_defaults.sql'), 'utf8');

function setupSeededDb(): { db: TestD1Database; fullSql: string } {
  const db = new TestD1Database();
  const seedSql = buildDevSeedSql('2026-12-15');
  db.exec(mig1);
  db.exec(mig2);
  db.exec(seedSql);
  return { db, fullSql: `${mig1}\n${mig2}\n${seedSql}` };
}

describe('D1 schema constraints, seed, concurrent fees & backup scripts', () => {
  const dbs: TestD1Database[] = [];
  const tempDirs: string[] = [];

  afterEach(() => {
    while (dbs.length) dbs.pop()?.close();
    while (tempDirs.length) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('applies migrations + idempotent 318-player dev seed cleanly and blocks production', () => {
    expect(() => assertNonProduction({ APP_ENV: 'production' })).toThrow(/production/i);
    expect(() => assertNonProduction({ NODE_ENV: 'development' }, 'fam-prod')).toThrow(/production/i);

    const { db } = setupSeededDb();
    dbs.push(db);

    // Re-running seed must be idempotent
    db.exec(buildDevSeedSql('2026-12-15'));

    const students = db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM students').get() as { cnt: number };
    const guardians = db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM guardians').get() as { cnt: number };
    const enrollments = db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM student_enrollments WHERE effective_to IS NULL').get() as { cnt: number };

    expect(students.cnt).toBe(318);
    expect(guardians.cnt).toBeGreaterThan(318); // includes shared-phone secondary guardians
    expect(enrollments.cnt).toBe(318);
  });

  it('enforces coach role on coach_assignments and protects history via ON DELETE RESTRICT', () => {
    const { db } = setupSeededDb();
    dbs.push(db);

    // stf-01 is role='admin' -> trigger must abort assigning them as coach
    expect(() =>
      db.sqlite
        .prepare(
          `INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, created_at, updated_at)
           VALUES ('ca-bad', 'stf-01', 'sq-u8', 'assistant', '2026-12-15', '2026-12-15T00:00:00Z', '2026-12-15T00:00:00Z')`,
        )
        .run(),
    ).toThrow(/coach role/i);

    // Deleting a student with enrollments/attendance must fail (ON DELETE RESTRICT)
    expect(() => db.sqlite.prepare("DELETE FROM students WHERE id = 'pl-0001'").run()).toThrow();

    // Cancelled session without reason must fail CHECK constraint
    expect(() =>
      db.sqlite
        .prepare(
          `INSERT INTO training_sessions (id, session_date, squad_id, batch_id, location_id, coach_id, start_time, end_time, status, cancellation_reason, created_at, updated_at)
           VALUES ('ses-bad', '2026-12-20', 'sq-u8', 'bt-an-eve', 'loc-annanagar', 'stf-06', '16:30', '18:00', 'cancelled', '   ', '2026-12-15T00:00:00Z', '2026-12-15T00:00:00Z')`,
        )
        .run(),
    ).toThrow();
  });

  it('supports shared family phone numbers without merging unrelated guardians', () => {
    const { db } = setupSeededDb();
    dbs.push(db);

    const shared = db.sqlite
      .prepare('SELECT phone, COUNT(*) AS cnt FROM guardians GROUP BY phone HAVING cnt > 1')
      .all() as Array<{ phone: string; cnt: number }>;
    expect(shared.length).toBeGreaterThanOrEqual(12);
  });

  it('prevents concurrent partial payments from causing an overpayment (atomic batch + meta.changes)', async () => {
    const { db } = setupSeededDb();
    dbs.push(db);
    const d1 = db.asD1();

    // Create a ₹5,000 (500,000 paise) fee charge
    const chargeId = 'fee-race-test';
    await d1
      .prepare(
        `INSERT INTO fee_charges (id, student_id, category_id, period_label, amount_paise, discount_paise, paid_paise, due_date, status, created_by_user_id, created_at, updated_at)
         VALUES (?1, 'pl-0001', 'fcat-monthly', 'Jan 2027 Race Test', 500000, 0, 0, '2027-01-05', 'unpaid', 'stf-01', '2026-12-15T00:00:00Z', '2026-12-15T00:00:00Z')`,
      )
      .bind(chargeId)
      .run();

    const attemptPayment = async (payId: string, idemKey: string, amountPaise: number) => {
      const now = '2026-12-15T08:00:00Z';
      const results = await d1.batch([
        d1
          .prepare(
            `INSERT INTO payments (
               id, idempotency_key, fee_charge_id, student_id, amount_paise,
               payment_date, payment_method, reference_code, notes,
               recorded_by_user_id, created_at, updated_at
             )
             SELECT
               ?1, ?2, fc.id, fc.student_id, ?3,
               '2026-12-15', 'upi', 'UTR-RACE', NULL,
               'stf-01', ?4, ?4
             FROM fee_charges fc
             WHERE fc.id = ?5
               AND fc.status IN ('unpaid', 'partial')
               AND (
                 fc.amount_paise - fc.discount_paise - COALESCE(
                   (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fc.id AND p.voided_at IS NULL),
                   0
                 )
               ) >= ?3`,
          )
          .bind(payId, idemKey, amountPaise, now, chargeId),
        d1
          .prepare(
            `UPDATE fee_charges
             SET
               paid_paise = COALESCE(
                 (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
                 0
               ),
               status = CASE
                 WHEN status = 'waived' THEN 'waived'
                 WHEN COALESCE(
                   (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
                   0
                 ) = 0 THEN 'unpaid'
                 WHEN COALESCE(
                   (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
                   0
                 ) >= (amount_paise - discount_paise) THEN 'paid'
                 ELSE 'partial'
               END,
               updated_at = ?1
             WHERE id = ?2`,
          )
          .bind(now, chargeId),
      ]);
      return results[0]?.meta.changes === 1;
    };

    // Two concurrent ₹4,000 payments against a ₹5,000 balance
    const [ok1, ok2] = await Promise.all([
      attemptPayment('pay-race-1', 'idem-race-1', 400000),
      attemptPayment('pay-race-2', 'idem-race-2', 400000),
    ]);

    expect([ok1, ok2].filter(Boolean)).toHaveLength(1);

    const charge = await d1
      .prepare('SELECT paid_paise, status FROM fee_charges WHERE id = ?1')
      .bind(chargeId)
      .first<{ paid_paise: number; status: string }>();
    const activePayments = await d1
      .prepare('SELECT COUNT(*) AS cnt, SUM(amount_paise) AS total FROM payments WHERE fee_charge_id = ?1 AND voided_at IS NULL')
      .bind(chargeId)
      .first<{ cnt: number; total: number }>();

    expect(activePayments?.cnt).toBe(1);
    expect(activePayments?.total).toBe(400000);
    expect(charge?.paid_paise).toBe(400000);
    expect(charge?.status).toBe('partial');
  });

  it('verifies backup integrity/counts and exports vendor-independent CSV bundle', () => {
    const { db, fullSql } = setupSeededDb();
    dbs.push(db);

    const report = verifySqlDump(fullSql, { students: 318 });
    expect(report.integrityCheck).toBe('ok');
    expect(report.foreignKeyViolations).toBe(0);
    expect(report.feeBalanceMismatches).toBe(0);
    expect(report.overpaymentCount).toBe(0);
    expect(report.counts.students).toBe(318);
    expect(report.counts.consent_records).toBeGreaterThan(0);

    const outDir = mkdtempSync(path.join(os.tmpdir(), 'fam-bundle-'));
    tempDirs.push(outDir);
    const manifest = exportAcademyBundle(fullSql, outDir);
    expect(manifest.tables['students']?.rows).toBe(318);
    expect(manifest.tables['students']?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(manifest.tables['fee_charges']?.rows).toBe(6);
  });
});
