import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export interface BackupVerificationResult {
  integrityCheck: string;
  foreignKeyViolations: number;
  feeBalanceMismatches: number;
  overpaymentCount: number;
  counts: {
    students: number;
    guardians: number;
    student_enrollments: number;
    student_attendance: number;
    fee_charges: number;
    payments: number;
    consent_records: number;
    consent_events: number;
    audit_logs: number;
  };
}

/**
 * Verifies an exported SQL dump offline in an isolated in-memory SQLite instance.
 * Reports ONLY structural integrity and non-PII record counts (never logs PII).
 */
export function verifySqlDump(
  sqlContent: string,
  expectedCounts?: Partial<BackupVerificationResult['counts']>,
): BackupVerificationResult {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(sqlContent);

    const integrityRow = db.prepare('PRAGMA integrity_check;').get() as { integrity_check: string } | undefined;
    const integrityCheck = integrityRow?.integrity_check ?? 'unknown';
    if (integrityCheck !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${integrityCheck}`);
    }

    const fkRows = db.prepare('PRAGMA foreign_key_check;').all();
    const foreignKeyViolations = fkRows.length;
    if (foreignKeyViolations > 0) {
      throw new Error(`Foreign key check failed with ${foreignKeyViolations} violation(s).`);
    }

    const mismatchRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM fee_charges fc
         WHERE fc.paid_paise != COALESCE(
           (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fc.id AND p.voided_at IS NULL),
           0
         )`,
      )
      .get() as { cnt: number };

    const overpayRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM fee_charges fc
         WHERE fc.paid_paise > (fc.amount_paise - fc.discount_paise)`,
      )
      .get() as { cnt: number };

    const countOf = (table: string): number => {
      const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
      return row.cnt;
    };

    const counts: BackupVerificationResult['counts'] = {
      students: countOf('students'),
      guardians: countOf('guardians'),
      student_enrollments: countOf('student_enrollments'),
      student_attendance: countOf('student_attendance'),
      fee_charges: countOf('fee_charges'),
      payments: countOf('payments'),
      consent_records: countOf('consent_records'),
      consent_events: countOf('consent_events'),
      audit_logs: countOf('audit_logs'),
    };

    if (mismatchRow.cnt > 0 || overpayRow.cnt > 0) {
      throw new Error(
        `Fee invariant failure: ${mismatchRow.cnt} balance mismatch(es), ${overpayRow.cnt} overpayment(s).`,
      );
    }

    if (expectedCounts) {
      for (const [table, expected] of Object.entries(expectedCounts)) {
        const actual = counts[table as keyof BackupVerificationResult['counts']];
        if (expected !== undefined && actual !== expected) {
          throw new Error(`Row count mismatch for ${table}: expected ${expected}, got ${actual}.`);
        }
      }
    }

    return {
      integrityCheck,
      foreignKeyViolations,
      feeBalanceMismatches: mismatchRow.cnt,
      overpaymentCount: overpayRow.cnt,
      counts,
    };
  } finally {
    db.close();
  }
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name: string): string | undefined => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const sqlPath = flag('sql');
  if (!sqlPath) {
    console.error('Usage: tsx scripts/verify-backup.ts --sql <dump.sql> [--manifest <manifest.json>]');
    process.exit(1);
    return;
  }
  const sqlContent = readFileSync(sqlPath, 'utf8');
  const manifestPath = flag('manifest');
  const expected = manifestPath
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { counts?: Partial<BackupVerificationResult['counts']> }).counts
    : undefined;

  const result = verifySqlDump(sqlContent, expected);
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
