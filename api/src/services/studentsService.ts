import type { AuthUser } from '../env.js';
import { computeEligibleAgeGroup, isPlayingUp } from '../lib/ageGroup.js';
import { ageOn, nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import {
  getAgeCutoffPolicy,
  isCoachMedicalReadEnabled,
  mapStudentRow,
  STUDENT_SELECT_SQL,
  type DbStudentRow,
  type PlayerListItem,
} from '../repositories/studentsRepo.js';
import { normalizeIndianMobile } from '../schemas/common.js';
import type {
  CreateStudentInput,
  LinkGuardianInput,
  ListGuardiansQuery,
  ListStudentsQuery,
  MedicalProfileInput,
  TransferEnrollmentInput,
  UpdateGuardianInput,
  UpdateStudentInput,
} from '../schemas/students.js';
import { buildAuditStatement } from './audit.js';

function assertStudentScope(auth: AuthUser, squadId: string): void {
  if (auth.role === 'coach' && !auth.squadIds.includes(squadId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only access players in your assigned squads.');
  }
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export async function listStudents(
  db: D1Database,
  auth: AuthUser,
  query: ListStudentsQuery,
): Promise<{ items: PlayerListItem[]; total: number; page: number; pageSize: number }> {
  if (query.squadId) {
    assertStudentScope(auth, query.squadId);
  }

  const clauses: string[] = ['st.archived_at IS NULL'];
  const params: unknown[] = [];

  if (auth.role === 'coach') {
    if (auth.squadIds.length === 0) {
      return { items: [], total: 0, page: query.page, pageSize: query.limit };
    }
    const placeholders = auth.squadIds.map((_, i) => `?${params.length + i + 1}`).join(', ');
    params.push(...auth.squadIds);
    clauses.push(`se.squad_id IN (${placeholders})`);
  }

  if (query.ageGroup) {
    params.push(query.ageGroup);
    clauses.push(`sq.age_group = ?${params.length}`);
  }
  if (query.squadId) {
    params.push(query.squadId);
    clauses.push(`se.squad_id = ?${params.length}`);
  }
  if (query.batchId) {
    params.push(query.batchId);
    clauses.push(`se.batch_id = ?${params.length}`);
  }
  if (query.status) {
    params.push(query.status);
    clauses.push(`st.status = ?${params.length}`);
  }
  if (query.q) {
    const pattern = `%${query.q.toLowerCase()}%`;
    params.push(pattern);
    const p = params.length;
    clauses.push(
      `(LOWER(st.first_name || ' ' || st.last_name) LIKE ?${p} OR LOWER(st.academy_code) LIKE ?${p} OR LOWER(COALESCE(g.name, '')) LIKE ?${p} OR COALESCE(g.phone, '') LIKE ?${p} OR LOWER(sq.name) LIKE ?${p} OR LOWER(bt.name) LIKE ?${p})`,
    );
  }

  const where = `WHERE ${clauses.join(' AND ')}`;

  const countRow = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM students st
       JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
       JOIN squads sq ON sq.id = se.squad_id
       JOIN batches bt ON bt.id = se.batch_id
       LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
       LEFT JOIN guardians g ON g.id = sg.guardian_id
       ${where}`,
    )
    .bind(...params)
    .first<{ cnt: number }>();

  const total = countRow?.cnt ?? 0;
  const offset = (query.page - 1) * query.limit;
  const listParams = [...params, query.limit, offset];

  const rows = await db
    .prepare(
      `${STUDENT_SELECT_SQL}
       ${where}
       ORDER BY LOWER(st.first_name) ASC, LOWER(st.last_name) ASC, st.id ASC
       LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
    )
    .bind(...listParams)
    .all<DbStudentRow>();

  return {
    items: (rows.results ?? []).map(mapStudentRow),
    total,
    page: query.page,
    pageSize: query.limit,
  };
}

export async function getStudentProfile(db: D1Database, auth: AuthUser, studentId: string) {
  const row = await db
    .prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1 AND st.archived_at IS NULL`)
    .bind(studentId)
    .first<DbStudentRow>();

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Player not found.');
  }
  assertStudentScope(auth, row.squad_id);

  const today = todayIST();
  const [policy, coachRow, guardiansRes, historyRes, sessionsRes] = await Promise.all([
    getAgeCutoffPolicy(db),
    db
      .prepare(
        `SELECT u.name
         FROM coach_assignments ca
         JOIN users u ON u.id = ca.user_id
         WHERE ca.squad_id = ?1 AND ca.assignment_role = 'lead' AND ca.effective_to IS NULL
         LIMIT 1`,
      )
      .bind(row.squad_id)
      .first<{ name: string }>(),
    db
      .prepare(
        `SELECT g.id, g.name, g.phone, g.alternate_phone, g.email, sg.relation, sg.is_primary, sg.can_pickup
         FROM student_guardians sg
         JOIN guardians g ON g.id = sg.guardian_id
         WHERE sg.student_id = ?1 AND g.archived_at IS NULL
         ORDER BY sg.is_primary DESC, sg.created_at ASC`,
      )
      .bind(studentId)
      .all<{
        id: string;
        name: string;
        phone: string;
        alternate_phone: string | null;
        email: string | null;
        relation: 'Father' | 'Mother' | 'Guardian';
        is_primary: number;
        can_pickup: number;
      }>(),
    db
      .prepare(
        `SELECT se.id, se.squad_id, sq.name AS squad_name, sq.age_group, se.batch_id, bt.name AS batch_name,
                se.effective_from, se.effective_to, se.change_reason
         FROM student_enrollments se
         JOIN squads sq ON sq.id = se.squad_id
         JOIN batches bt ON bt.id = se.batch_id
         WHERE se.student_id = ?1
         ORDER BY se.effective_from DESC, se.created_at DESC`,
      )
      .bind(studentId)
      .all<{
        id: string;
        squad_id: string;
        squad_name: string;
        age_group: string;
        batch_id: string;
        batch_name: string;
        effective_from: string;
        effective_to: string | null;
        change_reason: string | null;
      }>(),
    db
      .prepare(
        `SELECT ts.id AS session_id, ts.session_date, ts.status AS session_status, sa.status AS attendance_status
         FROM training_sessions ts
         LEFT JOIN student_attendance sa ON sa.session_id = ts.id AND sa.student_id = ?1
         WHERE ts.squad_id = ?2 AND ts.session_date <= ?3 AND ts.status != 'cancelled'
         ORDER BY ts.session_date DESC, ts.start_time DESC
         LIMIT 10`,
      )
      .bind(studentId, row.squad_id, today)
      .all<{
        session_id: string;
        session_date: string;
        session_status: string;
        attendance_status: 'present' | 'late' | 'absent' | 'excused' | null;
      }>(),
  ]);

  const recentSessions = sessionsRes.results ?? [];
  const completedMarks = recentSessions.filter((s) => s.session_status === 'completed' && s.attendance_status !== null);
  const attendedCount = completedMarks.filter(
    (s) => s.attendance_status === 'present' || s.attendance_status === 'late',
  ).length;
  const attendanceRate = completedMarks.length === 0 ? null : attendedCount / completedMarks.length;

  const base = mapStudentRow(row);
  const eligibleAgeGroup = computeEligibleAgeGroup(row.date_of_birth, today, policy);

  return {
    ...base,
    coachName: coachRow?.name ?? 'Unassigned',
    eligibleAgeGroup,
    isPlayingUp: isPlayingUp(eligibleAgeGroup, base.ageGroup),
    recentAttendance: recentSessions.map((s) => ({
      sessionId: s.session_id,
      date: s.session_date,
      status: s.attendance_status ?? ('unmarked' as const),
    })),
    attendanceRate,
    guardians: (guardiansRes.results ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      phone: g.phone,
      ...(g.alternate_phone ? { alternatePhone: g.alternate_phone } : {}),
      ...(g.email ? { email: g.email } : {}),
      relation: g.relation,
      isPrimary: g.is_primary === 1,
      canPickup: g.can_pickup === 1,
    })),
    enrollmentHistory: (historyRes.results ?? []).map((h) => ({
      id: h.id,
      squadId: h.squad_id,
      squadName: h.squad_name,
      ageGroup: h.age_group,
      batchId: h.batch_id,
      batchName: h.batch_name,
      effectiveFrom: h.effective_from,
      effectiveTo: h.effective_to,
      changeReason: h.change_reason,
    })),
  };
}

export async function createStudent(
  db: D1Database,
  actor: AuthUser,
  input: CreateStudentInput,
  ipAddress: string | null,
): Promise<PlayerListItem> {
  const today = todayIST();
  const age = ageOn(input.dateOfBirth, today);
  if (age < 4 || age > 19) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Academy players must be between 4 and 19 years old.', {
      dateOfBirth: 'Player age must be between 4 and 19 years.',
    });
  }

  const [squad, batch, duplicate] = await Promise.all([
    db.prepare('SELECT id, name FROM squads WHERE id = ?1 AND is_active = 1').bind(input.squadId).first<{ id: string; name: string }>(),
    db.prepare('SELECT id FROM batches WHERE id = ?1 AND is_active = 1').bind(input.batchId).first<{ id: string }>(),
    db
      .prepare(
        `SELECT id, first_name, last_name
         FROM students
         WHERE LOWER(first_name) = LOWER(?1) AND LOWER(last_name) = LOWER(?2)
           AND date_of_birth = ?3 AND archived_at IS NULL`,
      )
      .bind(input.firstName, input.lastName, input.dateOfBirth)
      .first<{ id: string; first_name: string; last_name: string }>(),
  ]);

  if (!squad) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active squad.', { squadId: 'Invalid or inactive squad.' });
  }
  if (!batch) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active training batch.', {
      batchId: 'Invalid or inactive batch.',
    });
  }
  if (duplicate) {
    throw new AppError(
      409,
      'CONFLICT',
      `${duplicate.first_name} ${duplicate.last_name} with this date of birth is already registered.`,
    );
  }

  let guardianId = input.existingGuardianId;
  let guardianRelation = input.existingGuardianRelation;

  if (guardianId) {
    const existingG = await db
      .prepare('SELECT id FROM guardians WHERE id = ?1 AND archived_at IS NULL')
      .bind(guardianId)
      .first<{ id: string }>();
    if (!existingG) {
      throw new AppError(404, 'NOT_FOUND', 'Selected existing guardian was not found.');
    }
  }

  const now = nowUTC();
  const studentId = createId('stu');
  const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM students').first<{ cnt: number }>();
  const seqNum = (countRow?.cnt ?? 0) + 1;
  const year = today.slice(0, 4);
  const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
  const academyCode = `FAM-${year}-${String(seqNum).padStart(4, '0')}-${suffix}`;

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO students (
           id, academy_code, first_name, last_name, date_of_birth, status, registration_status,
           preferred_position, joined_on, archived_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, 'trial', 'documents-pending', ?6, ?7, NULL, ?8, ?8)`,
      )
      .bind(
        studentId,
        academyCode,
        input.firstName,
        input.lastName,
        input.dateOfBirth,
        input.preferredPosition ?? null,
        today,
        now,
      ),
  ];

  if (!guardianId && input.guardian) {
    guardianId = createId('grd');
    guardianRelation = input.guardian.relation;
    statements.push(
      db
        .prepare(
          `INSERT INTO guardians (
             id, name, phone, alternate_phone, email, whatsapp_opt_in, archived_at, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, 1, NULL, ?6, ?6)`,
        )
        .bind(
          guardianId,
          input.guardian.name,
          input.guardian.phone,
          input.guardian.alternatePhone ?? null,
          input.guardian.email ?? null,
          now,
        ),
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO student_guardians (student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at)
         VALUES (?1, ?2, ?3, 1, 1, ?4, ?4)`,
      )
      .bind(studentId, guardianId, guardianRelation, now),
    db
      .prepare(
        `INSERT INTO student_enrollments (
           id, student_id, squad_id, batch_id, effective_from, effective_to, change_reason, changed_by_user_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, 'Initial enrollment', ?6, ?7, ?7)`,
      )
      .bind(createId('enr'), studentId, input.squadId, input.batchId, today, actor.id, now),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'student.created',
      entityType: 'student',
      entityId: studentId,
      summary: `Added ${input.firstName} ${input.lastName} to ${squad.name}`,
      metadata: { academyCode, squadId: input.squadId, batchId: input.batchId },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  const created = await db
    .prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1`)
    .bind(studentId)
    .first<DbStudentRow>();
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created player could not be loaded.');
  return mapStudentRow(created);
}

export async function updateStudent(
  db: D1Database,
  actor: AuthUser,
  studentId: string,
  input: UpdateStudentInput,
  ipAddress: string | null,
): Promise<PlayerListItem> {
  const existing = await db
    .prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1 AND st.archived_at IS NULL`)
    .bind(studentId)
    .first<DbStudentRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Player not found.');

  const nextFirst = input.firstName ?? existing.first_name;
  const nextLast = input.lastName ?? existing.last_name;
  const nextDob = input.dateOfBirth ?? existing.date_of_birth;
  const nextStatus = input.status ?? existing.status;
  const nextReg = input.registrationStatus ?? existing.registration_status;
  const nextPos = input.preferredPosition !== undefined ? input.preferredPosition : existing.preferred_position;

  if (input.dateOfBirth) {
    const age = ageOn(nextDob, todayIST());
    if (age < 4 || age > 19) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Academy players must be between 4 and 19 years old.');
    }
  }

  const now = nowUTC();
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE students
           SET first_name = ?1, last_name = ?2, date_of_birth = ?3, status = ?4,
               registration_status = ?5, preferred_position = ?6, updated_at = ?7
           WHERE id = ?8`,
        )
        .bind(nextFirst, nextLast, nextDob, nextStatus, nextReg, nextPos, now, studentId),
      buildAuditStatement(db, {
        actorUserId: actor.id,
        actorName: actor.name,
        category: 'player',
        action: 'student.updated',
        entityType: 'student',
        entityId: studentId,
        summary: `Updated profile for ${nextFirst} ${nextLast}`,
        ipAddress,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'Another active player with this name and date of birth already exists.');
    }
    throw err;
  }

  const updated = await db.prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1`).bind(studentId).first<DbStudentRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated player could not be loaded.');
  return mapStudentRow(updated);
}

export async function transferStudentEnrollment(
  db: D1Database,
  actor: AuthUser,
  studentId: string,
  input: TransferEnrollmentInput,
  ipAddress: string | null,
): Promise<PlayerListItem> {
  const existing = await db
    .prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1 AND st.archived_at IS NULL`)
    .bind(studentId)
    .first<DbStudentRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Player not found.');

  const [squad, batch] = await Promise.all([
    db.prepare('SELECT id, name FROM squads WHERE id = ?1 AND is_active = 1').bind(input.squadId).first<{ id: string; name: string }>(),
    db.prepare('SELECT id FROM batches WHERE id = ?1 AND is_active = 1').bind(input.batchId).first<{ id: string }>(),
  ]);
  if (!squad) throw new AppError(400, 'VALIDATION_ERROR', 'Selected squad does not exist or is inactive.');
  if (!batch) throw new AppError(400, 'VALIDATION_ERROR', 'Selected batch does not exist or is inactive.');

  const currentEnr = await db
    .prepare('SELECT id, effective_from FROM student_enrollments WHERE student_id = ?1 AND effective_to IS NULL')
    .bind(studentId)
    .first<{ id: string; effective_from: string }>();

  if (currentEnr && input.effectiveFrom < currentEnr.effective_from) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Effective date cannot be earlier than current enrollment start (${currentEnr.effective_from}).`,
    );
  }

  const now = nowUTC();
  const statements: D1PreparedStatement[] = [];
  if (currentEnr) {
    statements.push(
      db
        .prepare('UPDATE student_enrollments SET effective_to = ?1, updated_at = ?2 WHERE id = ?3')
        .bind(input.effectiveFrom, now, currentEnr.id),
    );
  }
  statements.push(
    db
      .prepare(
        `INSERT INTO student_enrollments (
           id, student_id, squad_id, batch_id, effective_from, effective_to, change_reason, changed_by_user_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?7, ?8, ?8)`,
      )
      .bind(
        createId('enr'),
        studentId,
        input.squadId,
        input.batchId,
        input.effectiveFrom,
        input.changeReason ?? 'Squad/batch reassignment',
        actor.id,
        now,
      ),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'student.enrollment_changed',
      entityType: 'student',
      entityId: studentId,
      summary: `Moved ${existing.first_name} ${existing.last_name} to ${squad.name}`,
      metadata: {
        fromSquadId: existing.squad_id,
        toSquadId: input.squadId,
        toBatchId: input.batchId,
        effectiveFrom: input.effectiveFrom,
      },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  const updated = await db.prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1`).bind(studentId).first<DbStudentRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated player could not be loaded.');
  return mapStudentRow(updated);
}

export async function archiveStudent(
  db: D1Database,
  actor: AuthUser,
  studentId: string,
  ipAddress: string | null,
): Promise<void> {
  const existing = await db
    .prepare('SELECT id, first_name, last_name FROM students WHERE id = ?1 AND archived_at IS NULL')
    .bind(studentId)
    .first<{ id: string; first_name: string; last_name: string }>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Player not found.');

  const now = nowUTC();
  const today = todayIST();

  await db.batch([
    db
      .prepare("UPDATE students SET archived_at = ?1, status = 'inactive', updated_at = ?1 WHERE id = ?2")
      .bind(now, studentId),
    db
      .prepare(
        `UPDATE student_enrollments
         SET effective_to = CASE WHEN effective_from > ?1 THEN effective_from ELSE ?1 END,
             updated_at = ?2
         WHERE student_id = ?3 AND effective_to IS NULL`,
      )
      .bind(today, now, studentId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'student.archived',
      entityType: 'student',
      entityId: studentId,
      summary: `Archived ${existing.first_name} ${existing.last_name}`,
      ipAddress,
      createdAt: now,
    }),
  ]);
}

/* ---------- Isolated Medical & Emergency Profiles ---------- */

export async function getStudentMedical(
  db: D1Database,
  auth: AuthUser,
  studentId: string,
  ipAddress: string | null,
) {
  const student = await db
    .prepare(
      `SELECT st.id, st.first_name, st.last_name, se.squad_id
       FROM students st
       JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
       WHERE st.id = ?1 AND st.archived_at IS NULL`,
    )
    .bind(studentId)
    .first<{ id: string; first_name: string; last_name: string; squad_id: string }>();

  if (!student) throw new AppError(404, 'NOT_FOUND', 'Player not found.');

  if (auth.role === 'coach') {
    const allowed = await isCoachMedicalReadEnabled(db);
    if (!allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Medical information access is currently restricted to administrators.');
    }
    assertStudentScope(auth, student.squad_id);
  }

  const profile = await db
    .prepare(
      `SELECT student_id, blood_group, allergies, medical_conditions, medications,
              emergency_contact_name, emergency_contact_relation, emergency_contact_phone, updated_at
       FROM student_medical_profiles
       WHERE student_id = ?1`,
    )
    .bind(studentId)
    .first<{
      student_id: string;
      blood_group: string | null;
      allergies: string | null;
      medical_conditions: string | null;
      medications: string | null;
      emergency_contact_name: string | null;
      emergency_contact_relation: string | null;
      emergency_contact_phone: string | null;
      updated_at: string;
    }>();

  // Always audit medical reads without recording raw medical text in audit metadata
  await buildAuditStatement(db, {
    actorUserId: auth.id,
    actorName: auth.name,
    category: 'player',
    action: 'student.medical_viewed',
    entityType: 'student',
    entityId: studentId,
    summary: `Viewed medical profile for ${student.first_name} ${student.last_name}`,
    ipAddress,
    createdAt: nowUTC(),
  }).run();

  return {
    studentId,
    bloodGroup: profile?.blood_group ?? null,
    allergies: profile?.allergies ?? null,
    medicalConditions: profile?.medical_conditions ?? null,
    medications: profile?.medications ?? null,
    emergencyContactName: profile?.emergency_contact_name ?? null,
    emergencyContactRelation: profile?.emergency_contact_relation ?? null,
    emergencyContactPhone: profile?.emergency_contact_phone ?? null,
    updatedAt: profile?.updated_at ?? null,
  };
}

export async function upsertStudentMedical(
  db: D1Database,
  actor: AuthUser,
  studentId: string,
  input: MedicalProfileInput,
  ipAddress: string | null,
) {
  const student = await db
    .prepare('SELECT id, first_name, last_name FROM students WHERE id = ?1 AND archived_at IS NULL')
    .bind(studentId)
    .first<{ id: string; first_name: string; last_name: string }>();
  if (!student) throw new AppError(404, 'NOT_FOUND', 'Player not found.');

  const existing = await db
    .prepare(
      `SELECT blood_group, allergies, medical_conditions, medications,
              emergency_contact_name, emergency_contact_relation, emergency_contact_phone
       FROM student_medical_profiles WHERE student_id = ?1`,
    )
    .bind(studentId)
    .first<{
      blood_group: string | null;
      allergies: string | null;
      medical_conditions: string | null;
      medications: string | null;
      emergency_contact_name: string | null;
      emergency_contact_relation: string | null;
      emergency_contact_phone: string | null;
    }>();

  const next = {
    bloodGroup: input.bloodGroup !== undefined ? input.bloodGroup : (existing?.blood_group ?? null),
    allergies: input.allergies !== undefined ? input.allergies : (existing?.allergies ?? null),
    medicalConditions:
      input.medicalConditions !== undefined ? input.medicalConditions : (existing?.medical_conditions ?? null),
    medications: input.medications !== undefined ? input.medications : (existing?.medications ?? null),
    emergencyContactName:
      input.emergencyContactName !== undefined
        ? input.emergencyContactName
        : (existing?.emergency_contact_name ?? null),
    emergencyContactRelation:
      input.emergencyContactRelation !== undefined
        ? input.emergencyContactRelation
        : (existing?.emergency_contact_relation ?? null),
    emergencyContactPhone:
      input.emergencyContactPhone !== undefined
        ? input.emergencyContactPhone
        : (existing?.emergency_contact_phone ?? null),
  };

  const now = nowUTC();
  const changedFields = Object.keys(input);

  await db.batch([
    db
      .prepare(
        `INSERT INTO student_medical_profiles (
           student_id, blood_group, allergies, medical_conditions, medications,
           emergency_contact_name, emergency_contact_relation, emergency_contact_phone,
           updated_by_user_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
         ON CONFLICT(student_id) DO UPDATE SET
           blood_group = excluded.blood_group,
           allergies = excluded.allergies,
           medical_conditions = excluded.medical_conditions,
           medications = excluded.medications,
           emergency_contact_name = excluded.emergency_contact_name,
           emergency_contact_relation = excluded.emergency_contact_relation,
           emergency_contact_phone = excluded.emergency_contact_phone,
           updated_by_user_id = excluded.updated_by_user_id,
           updated_at = excluded.updated_at`,
      )
      .bind(
        studentId,
        next.bloodGroup,
        next.allergies,
        next.medicalConditions,
        next.medications,
        next.emergencyContactName,
        next.emergencyContactRelation,
        next.emergencyContactPhone,
        actor.id,
        now,
      ),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'student.medical_updated',
      entityType: 'student',
      entityId: studentId,
      summary: `Updated medical profile for ${student.first_name} ${student.last_name}`,
      metadata: { changedFields },
      ipAddress,
      createdAt: now,
    }),
  ]);

  return { studentId, ...next, updatedAt: now };
}

/* ---------- Guardians (Multi-Guardian & Shared Family Phone Support) ---------- */

export async function searchGuardians(db: D1Database, query: ListGuardiansQuery) {
  const clauses: string[] = ['g.archived_at IS NULL'];
  const params: unknown[] = [];

  if (query.phone) {
    const normalized = normalizeIndianMobile(query.phone);
    params.push(`%${normalized}%`);
    clauses.push(`(g.phone LIKE ?${params.length} OR COALESCE(g.alternate_phone, '') LIKE ?${params.length})`);
  }
  if (query.q) {
    params.push(`%${query.q.toLowerCase()}%`);
    const p = params.length;
    clauses.push(`(LOWER(g.name) LIKE ?${p} OR g.phone LIKE ?${p} OR LOWER(COALESCE(g.email, '')) LIKE ?${p})`);
  }
  if (query.studentId) {
    params.push(query.studentId);
    clauses.push(
      `EXISTS (SELECT 1 FROM student_guardians sg2 WHERE sg2.guardian_id = g.id AND sg2.student_id = ?${params.length})`,
    );
  }

  params.push(query.limit);
  const rows = await db
    .prepare(
      `SELECT g.id, g.name, g.phone, g.alternate_phone, g.email, g.whatsapp_opt_in
       FROM guardians g
       WHERE ${clauses.join(' AND ')}
       ORDER BY LOWER(g.name) ASC
       LIMIT ?${params.length}`,
    )
    .bind(...params)
    .all<{
      id: string;
      name: string;
      phone: string;
      alternate_phone: string | null;
      email: string | null;
      whatsapp_opt_in: number;
    }>();

  const items = rows.results ?? [];
  if (items.length === 0) return [];

  const ids = items.map((g) => g.id);
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(', ');
  const linksRes = await db
    .prepare(
      `SELECT sg.guardian_id, sg.student_id, sg.relation, sg.is_primary,
              st.first_name || ' ' || st.last_name AS student_name
       FROM student_guardians sg
       JOIN students st ON st.id = sg.student_id AND st.archived_at IS NULL
       WHERE sg.guardian_id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<{
      guardian_id: string;
      student_id: string;
      relation: 'Father' | 'Mother' | 'Guardian';
      is_primary: number;
      student_name: string;
    }>();

  const linksByGuardian = new Map<
    string,
    Array<{ studentId: string; studentName: string; relation: 'Father' | 'Mother' | 'Guardian'; isPrimary: boolean }>
  >();
  for (const l of linksRes.results ?? []) {
    const arr = linksByGuardian.get(l.guardian_id) ?? [];
    arr.push({
      studentId: l.student_id,
      studentName: l.student_name,
      relation: l.relation,
      isPrimary: l.is_primary === 1,
    });
    linksByGuardian.set(l.guardian_id, arr);
  }

  return items.map((g) => ({
    id: g.id,
    name: g.name,
    phone: g.phone,
    ...(g.alternate_phone ? { alternatePhone: g.alternate_phone } : {}),
    ...(g.email ? { email: g.email } : {}),
    whatsappOptIn: g.whatsapp_opt_in === 1,
    linkedStudents: linksByGuardian.get(g.id) ?? [],
  }));
}

export async function addGuardianToStudent(
  db: D1Database,
  actor: AuthUser,
  studentId: string,
  input: LinkGuardianInput,
  ipAddress: string | null,
) {
  const student = await db
    .prepare('SELECT id, first_name, last_name FROM students WHERE id = ?1 AND archived_at IS NULL')
    .bind(studentId)
    .first<{ id: string; first_name: string; last_name: string }>();
  if (!student) throw new AppError(404, 'NOT_FOUND', 'Player not found.');

  const now = nowUTC();
  const statements: D1PreparedStatement[] = [];
  let guardianId: string;
  let guardianName: string;

  if ('existingGuardianId' in input) {
    const existingG = await db
      .prepare('SELECT id, name FROM guardians WHERE id = ?1 AND archived_at IS NULL')
      .bind(input.existingGuardianId)
      .first<{ id: string; name: string }>();
    if (!existingG) throw new AppError(404, 'NOT_FOUND', 'Guardian not found.');
    const alreadyLinked = await db
      .prepare('SELECT student_id FROM student_guardians WHERE student_id = ?1 AND guardian_id = ?2')
      .bind(studentId, existingG.id)
      .first<{ student_id: string }>();
    if (alreadyLinked) {
      throw new AppError(409, 'CONFLICT', 'This guardian is already linked to the player.');
    }
    guardianId = existingG.id;
    guardianName = existingG.name;
  } else {
    guardianId = createId('grd');
    guardianName = input.name;
    statements.push(
      db
        .prepare(
          `INSERT INTO guardians (
             id, name, phone, alternate_phone, email, whatsapp_opt_in, archived_at, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, 1, NULL, ?6, ?6)`,
        )
        .bind(guardianId, input.name, input.phone, input.alternatePhone ?? null, input.email ?? null, now),
    );
  }

  if (input.isPrimary) {
    statements.push(
      db
        .prepare('UPDATE student_guardians SET is_primary = 0, updated_at = ?1 WHERE student_id = ?2 AND is_primary = 1')
        .bind(now, studentId),
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO student_guardians (student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
      )
      .bind(studentId, guardianId, input.relation, input.isPrimary ? 1 : 0, input.canPickup ? 1 : 0, now),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'guardian.linked',
      entityType: 'student',
      entityId: studentId,
      summary: `Linked guardian ${guardianName} (${input.relation}) to ${student.first_name} ${student.last_name}`,
      metadata: { guardianId, isPrimary: input.isPrimary },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  const row = await db
    .prepare(
      `SELECT g.id, g.name, g.phone, g.alternate_phone, g.email, sg.relation, sg.is_primary, sg.can_pickup
       FROM student_guardians sg
       JOIN guardians g ON g.id = sg.guardian_id
       WHERE sg.student_id = ?1 AND sg.guardian_id = ?2`,
    )
    .bind(studentId, guardianId)
    .first<{
      id: string;
      name: string;
      phone: string;
      alternate_phone: string | null;
      email: string | null;
      relation: 'Father' | 'Mother' | 'Guardian';
      is_primary: number;
      can_pickup: number;
    }>();

  return {
    id: row!.id,
    name: row!.name,
    phone: row!.phone,
    ...(row!.alternate_phone ? { alternatePhone: row!.alternate_phone } : {}),
    ...(row!.email ? { email: row!.email } : {}),
    relation: row!.relation,
    isPrimary: row!.is_primary === 1,
    canPickup: row!.can_pickup === 1,
  };
}

export async function updateGuardian(
  db: D1Database,
  actor: AuthUser,
  guardianId: string,
  input: UpdateGuardianInput,
  ipAddress: string | null,
) {
  const existing = await db
    .prepare('SELECT id, name, phone, alternate_phone, email, whatsapp_opt_in FROM guardians WHERE id = ?1 AND archived_at IS NULL')
    .bind(guardianId)
    .first<{
      id: string;
      name: string;
      phone: string;
      alternate_phone: string | null;
      email: string | null;
      whatsapp_opt_in: number;
    }>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Guardian not found.');

  const nextName = input.name ?? existing.name;
  const nextPhone = input.phone ?? existing.phone;
  const nextAlt = input.alternatePhone !== undefined ? input.alternatePhone : existing.alternate_phone;
  const nextEmail = input.email !== undefined ? input.email : existing.email;
  const nextOptIn = input.whatsappOptIn !== undefined ? (input.whatsappOptIn ? 1 : 0) : existing.whatsapp_opt_in;
  const now = nowUTC();

  await db.batch([
    db
      .prepare(
        `UPDATE guardians
         SET name = ?1, phone = ?2, alternate_phone = ?3, email = ?4, whatsapp_opt_in = ?5, updated_at = ?6
         WHERE id = ?7`,
      )
      .bind(nextName, nextPhone, nextAlt, nextEmail, nextOptIn, now, guardianId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'guardian.updated',
      entityType: 'guardian',
      entityId: guardianId,
      summary: `Updated guardian contact details for ${nextName}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  return {
    id: guardianId,
    name: nextName,
    phone: nextPhone,
    ...(nextAlt ? { alternatePhone: nextAlt } : {}),
    ...(nextEmail ? { email: nextEmail } : {}),
    whatsappOptIn: nextOptIn === 1,
  };
}

export async function unlinkGuardianFromStudent(
  db: D1Database,
  actor: AuthUser,
  studentId: string,
  guardianId: string,
  ipAddress: string | null,
): Promise<void> {
  const linksRes = await db
    .prepare('SELECT guardian_id, is_primary FROM student_guardians WHERE student_id = ?1 ORDER BY created_at ASC')
    .bind(studentId)
    .all<{ guardian_id: string; is_primary: number }>();

  const links = linksRes.results ?? [];
  const target = links.find((l) => l.guardian_id === guardianId);
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Guardian link not found for this player.');

  if (links.length <= 1) {
    throw new AppError(
      422,
      'BUSINESS_RULE_VIOLATION',
      'Every player must have at least one linked guardian.',
    );
  }

  const now = nowUTC();
  const statements: D1PreparedStatement[] = [
    db
      .prepare('DELETE FROM student_guardians WHERE student_id = ?1 AND guardian_id = ?2')
      .bind(studentId, guardianId),
  ];

  if (target.is_primary === 1) {
    const replacement = links.find((l) => l.guardian_id !== guardianId);
    if (replacement) {
      statements.push(
        db
          .prepare('UPDATE student_guardians SET is_primary = 1, updated_at = ?1 WHERE student_id = ?2 AND guardian_id = ?3')
          .bind(now, studentId, replacement.guardian_id),
      );
    }
  }

  statements.push(
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'player',
      action: 'guardian.unlinked',
      entityType: 'student',
      entityId: studentId,
      summary: 'Unlinked a guardian from player profile',
      metadata: { guardianId },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);
}
