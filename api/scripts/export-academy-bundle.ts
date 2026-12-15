import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export interface ExportBundleManifest {
  exportedAt: string;
  tables: Record<string, { file: string; rows: number; sha256: string }>;
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(columns: string[], rows: Array<Record<string, unknown>>): string {
  const header = columns.map(csvCell).join(',');
  const body = rows.map((row) => columns.map((col) => csvCell(row[col])).join(','));
  return [header, ...body].join('\n') + '\n';
}

const EXPORT_QUERIES: ReadonlyArray<{ name: string; file: string; sql: string }> = [
  {
    name: 'students',
    file: 'students.csv',
    sql: 'SELECT id, academy_code, first_name, last_name, date_of_birth, status, registration_status, preferred_position, joined_on, archived_at, created_at, updated_at FROM students ORDER BY academy_code',
  },
  {
    name: 'guardians',
    file: 'guardians.csv',
    sql: 'SELECT id, name, phone, alternate_phone, email, whatsapp_opt_in, archived_at, created_at, updated_at FROM guardians ORDER BY id',
  },
  {
    name: 'student_guardians',
    file: 'student_guardians.csv',
    sql: 'SELECT student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at FROM student_guardians ORDER BY student_id, is_primary DESC',
  },
  {
    name: 'student_enrollments',
    file: 'enrollments.csv',
    sql: 'SELECT id, student_id, squad_id, batch_id, effective_from, effective_to, change_reason, created_at, updated_at FROM student_enrollments ORDER BY student_id, effective_from',
  },
  {
    name: 'student_attendance',
    file: 'attendance.csv',
    sql: 'SELECT sa.id, ts.session_date, ts.squad_id, sa.session_id, sa.student_id, sa.status, sa.note, sa.marked_at FROM student_attendance sa JOIN training_sessions ts ON ts.id = sa.session_id ORDER BY ts.session_date, sa.student_id',
  },
  {
    name: 'fee_charges',
    file: 'fee_charges.csv',
    sql: 'SELECT id, student_id, category_id, period_label, amount_paise, discount_paise, paid_paise, due_date, status, notes, created_at, updated_at FROM fee_charges ORDER BY due_date, id',
  },
  {
    name: 'payments',
    file: 'payments.csv',
    sql: 'SELECT id, fee_charge_id, student_id, amount_paise, payment_date, payment_method, reference_code, voided_at, void_reason, created_at FROM payments ORDER BY payment_date, id',
  },
  {
    name: 'consent_records',
    file: 'consents.csv',
    sql: 'SELECT id, student_id, guardian_id, form_type, purpose, form_version, sent_on, status, guardian_relation, signer_name, verification_method, signed_at, withdrawn_at, withdrawal_reason FROM consent_records ORDER BY sent_on, id',
  },
  {
    name: 'tournaments',
    file: 'tournaments.csv',
    sql: 'SELECT id, name, start_date, end_date, venue, venue_address, default_reporting_time, kit_requirements, organizer_name, organizer_phone, emergency_contact_phone, entry_status FROM tournaments ORDER BY start_date, id',
  },
  {
    name: 'tournament_matches',
    file: 'tournament_matches.csv',
    sql: 'SELECT id, tournament_id, squad_id, match_date, reporting_time, kickoff_time, opponent_name, pitch_name, match_format, status, result_summary FROM tournament_matches ORDER BY match_date, kickoff_time',
  },
];

/**
 * Exports a portable, human-readable dataset bundle (CSVs + non-PII manifest)
 * directly from any SQL backup dump with zero dependency on Cloudflare or Clerk.
 */
export function exportAcademyBundle(sqlContent: string, outDir: string): ExportBundleManifest {
  mkdirSync(outDir, { recursive: true });
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(sqlContent);

    const manifest: ExportBundleManifest = {
      exportedAt: new Date().toISOString(),
      tables: {},
    };

    for (const q of EXPORT_QUERIES) {
      const stmt = db.prepare(q.sql);
      const rows = stmt.all() as Array<Record<string, unknown>>;
      const cols = stmt.columns().map((c) => c.name);
      const csv = rowsToCsv(cols, rows);
      const filePath = path.join(outDir, q.file);
      writeFileSync(filePath, csv, 'utf8');
      const sha256 = createHash('sha256').update(csv, 'utf8').digest('hex');
      manifest.tables[q.name] = { file: q.file, rows: rows.length, sha256 };
    }

    writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
    return manifest;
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
  const outDir = flag('out') ?? 'export-output';
  if (!sqlPath) {
    console.error('Usage: tsx scripts/export-academy-bundle.ts --sql <dump.sql> [--out <dir>]');
    process.exit(1);
    return;
  }
  const sqlContent = readFileSync(sqlPath, 'utf8');
  const manifest = exportAcademyBundle(sqlContent, path.resolve(outDir));
  console.log(JSON.stringify(manifest, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
