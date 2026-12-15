import type { AuthUser } from '../env.js';
import { addDays, nowUTC, todayIST, weekdayOf } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import { mapStudentRow, STUDENT_SELECT_SQL, type DbStudentRow } from '../repositories/studentsRepo.js';
import type {
  AttendanceStatus,
  CreateSessionInput,
  GenerateSessionsInput,
  ListSessionsQuery,
  SaveAttendanceInput,
} from '../schemas/sessions.js';
import { buildAuditStatement } from './audit.js';

export interface SessionSummary {
  id: string;
  date: string;
  squadId: string;
  squadName: string;
  batchId: string;
  batchName: string;
  locationId: string;
  locationName: string;
  coachId: string;
  coachName: string;
  startTime: string;
  endTime: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  cancellationReason?: string;
  rosterCount: number;
  markedCount: number;
  attendedCount: number;
}

interface DbSessionRow {
  id: string;
  session_date: string;
  squad_id: string;
  squad_name: string;
  batch_id: string;
  batch_name: string;
  location_id: string;
  location_name: string;
  coach_id: string;
  coach_name: string;
  start_time: string;
  end_time: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  cancellation_reason: string | null;
  attendance_saved_at: string | null;
}

const SESSION_BASE_SQL = `
  SELECT
    ts.id, ts.session_date,
    ts.squad_id, sq.name AS squad_name,
    ts.batch_id, bt.name AS batch_name,
    ts.location_id, loc.name AS location_name,
    ts.coach_id, u.name AS coach_name,
    ts.start_time, ts.end_time, ts.status,
    ts.cancellation_reason, ts.attendance_saved_at
  FROM training_sessions ts
  JOIN squads sq ON sq.id = ts.squad_id
  JOIN batches bt ON bt.id = ts.batch_id
  JOIN locations loc ON loc.id = ts.location_id
  JOIN users u ON u.id = ts.coach_id
`;

function assertSessionAccess(auth: AuthUser, row: Pick<DbSessionRow, 'squad_id' | 'coach_id'>) {
  if (auth.role === 'coach' && !auth.squadIds.includes(row.squad_id) && row.coach_id !== auth.id) {
    throw new AppError(403, 'FORBIDDEN', 'You can only access sessions for your assigned squads.');
  }
}

export async function hydrateSessionSummaries(db: D1Database, rows: DbSessionRow[]): Promise<SessionSummary[]> {
  if (rows.length === 0) return [];

  const squadIds = [...new Set(rows.map((r) => r.squad_id))];
  const sessionIds = rows.map((r) => r.id);

  const sqPlaceholders = squadIds.map((_, i) => `?${i + 1}`).join(', ');
  const sesPlaceholders = sessionIds.map((_, i) => `?${i + 1}`).join(', ');

  const [rosterRes, attRes] = await Promise.all([
    db
      .prepare(
        `SELECT se.squad_id, st.id AS student_id
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         WHERE se.effective_to IS NULL
           AND st.archived_at IS NULL
           AND st.status IN ('active', 'trial')
           AND se.squad_id IN (${sqPlaceholders})`,
      )
      .bind(...squadIds)
      .all<{ squad_id: string; student_id: string }>(),
    db
      .prepare(
        `SELECT session_id, student_id, status
         FROM student_attendance
         WHERE session_id IN (${sesPlaceholders})`,
      )
      .bind(...sessionIds)
      .all<{ session_id: string; student_id: string; status: AttendanceStatus }>(),
  ]);

  const rosterBySquad = new Map<string, Set<string>>();
  for (const r of rosterRes.results ?? []) {
    const set = rosterBySquad.get(r.squad_id) ?? new Set<string>();
    set.add(r.student_id);
    rosterBySquad.set(r.squad_id, set);
  }

  const attBySession = new Map<string, Array<{ student_id: string; status: AttendanceStatus }>>();
  for (const a of attRes.results ?? []) {
    const list = attBySession.get(a.session_id) ?? [];
    list.push({ student_id: a.student_id, status: a.status });
    attBySession.set(a.session_id, list);
  }

  return rows.map((row) => {
    const roster = rosterBySquad.get(row.squad_id) ?? new Set<string>();
    const marks = (attBySession.get(row.id) ?? []).filter((m) => roster.has(m.student_id));
    return {
      id: row.id,
      date: row.session_date,
      squadId: row.squad_id,
      squadName: row.squad_name,
      batchId: row.batch_id,
      batchName: row.batch_name,
      locationId: row.location_id,
      locationName: row.location_name,
      coachId: row.coach_id,
      coachName: row.coach_name,
      startTime: row.start_time,
      endTime: row.end_time,
      status: row.status,
      ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
      rosterCount: roster.size,
      markedCount: marks.length,
      attendedCount: marks.filter((m) => m.status === 'present' || m.status === 'late').length,
    };
  });
}

export async function listSessions(
  db: D1Database,
  auth: AuthUser,
  query: ListSessionsQuery,
): Promise<SessionSummary[]> {
  const date = query.date ?? todayIST();
  const clauses: string[] = ['ts.session_date = ?1'];
  const params: unknown[] = [date];

  if (auth.role === 'coach') {
    if (auth.squadIds.length === 0) {
      params.push(auth.id);
      clauses.push(`ts.coach_id = ?${params.length}`);
    } else {
      const sqPlaceholders = auth.squadIds.map((_, i) => `?${params.length + i + 1}`).join(', ');
      params.push(...auth.squadIds);
      params.push(auth.id);
      clauses.push(`(ts.squad_id IN (${sqPlaceholders}) OR ts.coach_id = ?${params.length})`);
    }
  }

  if (query.locationId) {
    params.push(query.locationId);
    clauses.push(`ts.location_id = ?${params.length}`);
  }
  if (query.batchId) {
    params.push(query.batchId);
    clauses.push(`ts.batch_id = ?${params.length}`);
  }

  const res = await db
    .prepare(
      `${SESSION_BASE_SQL}
       WHERE ${clauses.join(' AND ')}
       ORDER BY ts.start_time ASC, sq.name ASC`,
    )
    .bind(...params)
    .all<DbSessionRow>();

  return hydrateSessionSummaries(db, res.results ?? []);
}

export async function getSessionDetail(db: D1Database, auth: AuthUser, sessionId: string) {
  const row = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(sessionId).first<DbSessionRow>();
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Training session not found.');
  assertSessionAccess(auth, row);

  const [summaries, rosterRes, attRes] = await Promise.all([
    hydrateSessionSummaries(db, [row]),
    db
      .prepare(
        `${STUDENT_SELECT_SQL}
         WHERE se.squad_id = ?1 AND st.archived_at IS NULL AND st.status IN ('active', 'trial')
         ORDER BY LOWER(st.first_name) ASC, LOWER(st.last_name) ASC`,
      )
      .bind(row.squad_id)
      .all<DbStudentRow>(),
    db
      .prepare('SELECT student_id, status FROM student_attendance WHERE session_id = ?1')
      .bind(sessionId)
      .all<{ student_id: string; status: AttendanceStatus }>(),
  ]);

  const summary = summaries[0]!;
  const attendance: Record<string, AttendanceStatus> = {};
  for (const a of attRes.results ?? []) {
    attendance[a.student_id] = a.status;
  }

  return {
    ...summary,
    roster: (rosterRes.results ?? []).map(mapStudentRow),
    attendance,
    ...(row.attendance_saved_at ? { attendanceSavedAt: row.attendance_saved_at } : {}),
  };
}

export async function createSession(
  db: D1Database,
  actor: AuthUser,
  input: CreateSessionInput,
  ipAddress: string | null,
): Promise<SessionSummary> {
  const [squad, batch, location, coach] = await Promise.all([
    db.prepare('SELECT id, name FROM squads WHERE id = ?1 AND is_active = 1').bind(input.squadId).first<{ id: string; name: string }>(),
    db.prepare('SELECT id FROM batches WHERE id = ?1 AND is_active = 1').bind(input.batchId).first<{ id: string }>(),
    db.prepare('SELECT id FROM locations WHERE id = ?1 AND is_active = 1').bind(input.locationId).first<{ id: string }>(),
    db.prepare("SELECT id FROM users WHERE id = ?1 AND role = 'coach' AND is_active = 1").bind(input.coachId).first<{ id: string }>(),
  ]);
  if (!squad) throw new AppError(400, 'VALIDATION_ERROR', 'Squad does not exist or is inactive.');
  if (!batch) throw new AppError(400, 'VALIDATION_ERROR', 'Batch does not exist or is inactive.');
  if (!location) throw new AppError(400, 'VALIDATION_ERROR', 'Location does not exist or is inactive.');
  if (!coach) throw new AppError(400, 'VALIDATION_ERROR', 'Coach must be an active user with coach role.');

  const duplicate = await db
    .prepare('SELECT id FROM training_sessions WHERE session_date = ?1 AND squad_id = ?2 AND start_time = ?3')
    .bind(input.date, input.squadId, input.startTime)
    .first<{ id: string }>();
  if (duplicate) {
    throw new AppError(409, 'CONFLICT', 'A session for this squad at this date and start time already exists.');
  }

  const id = createId('ses');
  const now = nowUTC();
  await db.batch([
    db
      .prepare(
        `INSERT INTO training_sessions (
           id, session_date, squad_id, batch_id, location_id, coach_id,
           start_time, end_time, status, cancellation_reason, attendance_saved_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'scheduled', NULL, NULL, ?9, ?9)`,
      )
      .bind(id, input.date, input.squadId, input.batchId, input.locationId, input.coachId, input.startTime, input.endTime, now),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'session',
      action: 'session.created',
      entityType: 'training_session',
      entityId: id,
      summary: `Scheduled ${squad.name} session on ${input.date}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const created = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(id).first<DbSessionRow>();
  const summaries = await hydrateSessionSummaries(db, created ? [created] : []);
  if (!summaries[0]) throw new AppError(500, 'INTERNAL_ERROR', 'Created session could not be loaded.');
  return summaries[0];
}

export async function generateSessions(
  db: D1Database,
  actor: AuthUser,
  input: GenerateSessionsInput,
  ipAddress: string | null,
): Promise<{ created: number; skipped: number }> {
  const squadRows = await db
    .prepare(
      `SELECT sq.id AS squad_id, sq.default_batch_id AS batch_id,
              bt.location_id, bt.days_json, bt.start_time, bt.end_time,
              ca.user_id AS coach_id
       FROM squads sq
       JOIN batches bt ON bt.id = sq.default_batch_id AND bt.is_active = 1
       JOIN coach_assignments ca ON ca.squad_id = sq.id AND ca.assignment_role = 'lead' AND ca.effective_to IS NULL
       JOIN users u ON u.id = ca.user_id AND u.is_active = 1
       WHERE sq.is_active = 1`,
    )
    .all<{
      squad_id: string;
      batch_id: string;
      location_id: string;
      days_json: string;
      start_time: string;
      end_time: string;
      coach_id: string;
    }>();

  const activeSquads = (squadRows.results ?? []).map((r) => ({
    ...r,
    days: JSON.parse(r.days_json) as string[],
  }));

  const existingRes = await db
    .prepare('SELECT session_date, squad_id, start_time FROM training_sessions WHERE session_date BETWEEN ?1 AND ?2')
    .bind(input.fromDate, input.toDate)
    .all<{ session_date: string; squad_id: string; start_time: string }>();

  const existingKeys = new Set(
    (existingRes.results ?? []).map((r) => `${r.session_date}|${r.squad_id}|${r.start_time}`),
  );

  const now = nowUTC();
  const statements: D1PreparedStatement[] = [];
  let created = 0;
  let skipped = 0;

  for (let date = input.fromDate; date <= input.toDate; date = addDays(date, 1)) {
    const wd = weekdayOf(date);
    for (const sq of activeSquads) {
      if (!sq.days.includes(wd)) continue;
      const key = `${date}|${sq.squad_id}|${sq.start_time}`;
      if (existingKeys.has(key)) {
        skipped++;
        continue;
      }
      existingKeys.add(key);
      created++;
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO training_sessions (
               id, session_date, squad_id, batch_id, location_id, coach_id,
               start_time, end_time, status, cancellation_reason, attendance_saved_at, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'scheduled', NULL, NULL, ?9, ?9)`,
          )
          .bind(
            `ses-${date}-${sq.squad_id}`,
            date,
            sq.squad_id,
            sq.batch_id,
            sq.location_id,
            sq.coach_id,
            sq.start_time,
            sq.end_time,
            now,
          ),
      );
    }
  }

  if (statements.length > 0) {
    statements.push(
      buildAuditStatement(db, {
        actorUserId: actor.id,
        actorName: actor.name,
        category: 'session',
        action: 'session.schedule_generated',
        entityType: 'training_session',
        entityId: `${input.fromDate}_${input.toDate}`,
        summary: `Generated ${created} training sessions (${input.fromDate} to ${input.toDate})`,
        metadata: { created, skipped },
        ipAddress,
        createdAt: now,
      }),
    );
    await db.batch(statements);
  }

  return { created, skipped };
}

export async function saveSessionAttendance(
  db: D1Database,
  auth: AuthUser,
  sessionId: string,
  input: SaveAttendanceInput,
  ipAddress: string | null,
) {
  const row = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(sessionId).first<DbSessionRow>();
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Training session not found.');
  assertSessionAccess(auth, row);

  if (row.status === 'cancelled') {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Attendance cannot be saved for a cancelled session.');
  }

  const rosterRes = await db
    .prepare(
      `SELECT st.id
       FROM student_enrollments se
       JOIN students st ON st.id = se.student_id
       WHERE se.squad_id = ?1 AND se.effective_to IS NULL
         AND st.archived_at IS NULL AND st.status IN ('active', 'trial')`,
    )
    .bind(row.squad_id)
    .all<{ id: string }>();

  const rosterIds = new Set((rosterRes.results ?? []).map((r) => r.id));
  const entries = Object.entries(input.attendance);
  for (const [studentId] of entries) {
    if (!rosterIds.has(studentId)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Player ${studentId} is not enrolled in this squad's roster.`);
    }
  }

  const now = nowUTC();
  const nextStatus = rosterIds.size > 0 && [...rosterIds].every((id) => input.attendance[id] !== undefined)
    ? 'completed'
    : 'scheduled';

  const statements: D1PreparedStatement[] = [];
  for (const [studentId, status] of entries) {
    const note = input.notes?.[studentId] ?? null;
    statements.push(
      db
        .prepare(
          `INSERT INTO student_attendance (
             id, session_id, student_id, status, note, marked_by_user_id, marked_at, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?7)
           ON CONFLICT(session_id, student_id) DO UPDATE SET
             status = excluded.status,
             note = COALESCE(excluded.note, student_attendance.note),
             marked_by_user_id = excluded.marked_by_user_id,
             marked_at = excluded.marked_at,
             updated_at = excluded.updated_at`,
        )
        .bind(createId('att'), sessionId, studentId, status, note, auth.id, now),
    );
  }

  statements.push(
    db
      .prepare(
        `UPDATE training_sessions
         SET status = ?1, attendance_saved_at = ?2, updated_at = ?2
         WHERE id = ?3`,
      )
      .bind(nextStatus, now, sessionId),
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'attendance',
      action: 'attendance.saved',
      entityType: 'training_session',
      entityId: sessionId,
      summary: `Saved attendance for ${row.squad_name} (${entries.length} marked)`,
      metadata: { markedCount: entries.length, status: nextStatus },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);
  return getSessionDetail(db, auth, sessionId);
}

export async function cancelTrainingSession(
  db: D1Database,
  auth: AuthUser,
  sessionId: string,
  reason: string,
  ipAddress: string | null,
): Promise<SessionSummary> {
  const row = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(sessionId).first<DbSessionRow>();
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Training session not found.');
  assertSessionAccess(auth, row);

  const now = nowUTC();
  await db.batch([
    db
      .prepare("UPDATE training_sessions SET status = 'cancelled', cancellation_reason = ?1, updated_at = ?2 WHERE id = ?3")
      .bind(reason, now, sessionId),
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'session',
      action: 'session.cancelled',
      entityType: 'training_session',
      entityId: sessionId,
      summary: `Cancelled ${row.squad_name} session: ${reason}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const updated = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(sessionId).first<DbSessionRow>();
  const summaries = await hydrateSessionSummaries(db, updated ? [updated] : []);
  return summaries[0]!;
}

export async function restoreTrainingSession(
  db: D1Database,
  auth: AuthUser,
  sessionId: string,
  ipAddress: string | null,
): Promise<SessionSummary> {
  const row = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(sessionId).first<DbSessionRow>();
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Training session not found.');
  assertSessionAccess(auth, row);

  const [rosterCountRow, markedCountRow] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         WHERE se.squad_id = ?1 AND se.effective_to IS NULL
           AND st.archived_at IS NULL AND st.status IN ('active', 'trial')`,
      )
      .bind(row.squad_id)
      .first<{ cnt: number }>(),
    db
      .prepare('SELECT COUNT(*) AS cnt FROM student_attendance WHERE session_id = ?1')
      .bind(sessionId)
      .first<{ cnt: number }>(),
  ]);

  const rosterCount = rosterCountRow?.cnt ?? 0;
  const markedCount = markedCountRow?.cnt ?? 0;
  const nextStatus = rosterCount > 0 && markedCount >= rosterCount ? 'completed' : 'scheduled';
  const now = nowUTC();

  await db.batch([
    db
      .prepare('UPDATE training_sessions SET status = ?1, cancellation_reason = NULL, updated_at = ?2 WHERE id = ?3')
      .bind(nextStatus, now, sessionId),
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'session',
      action: 'session.restored',
      entityType: 'training_session',
      entityId: sessionId,
      summary: `Restored ${row.squad_name} session`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const updated = await db.prepare(`${SESSION_BASE_SQL} WHERE ts.id = ?1`).bind(sessionId).first<DbSessionRow>();
  const summaries = await hydrateSessionSummaries(db, updated ? [updated] : []);
  return summaries[0]!;
}
