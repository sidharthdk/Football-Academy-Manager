import type { AuthUser } from '../env.js';
import type { AgeGroup } from '../lib/ageGroup.js';
import { ageOn, nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import { mapStudentRow, STUDENT_SELECT_SQL, type DbStudentRow, type PlayerListItem } from '../repositories/studentsRepo.js';
import type {
  ConvertEnquiryInput,
  CreateEnquiryInput,
  CreateTrialInput,
  ListEnquiriesQuery,
  ListTrialsQuery,
  UpdateEnquiryInput,
  UpdateTrialInput,
} from '../schemas/enquiries.js';
import { buildAuditStatement } from './audit.js';

export interface EnquiryItem {
  id: string;
  childName: string;
  guardianName: string;
  phone: string;
  email?: string;
  ageGroup: AgeGroup;
  source: 'Website' | 'Walk-in' | 'Referral' | 'Instagram' | 'Phone';
  status: 'new' | 'contacted' | 'trial-booked' | 'converted' | 'closed';
  receivedAt: string;
  followUpDue: string;
  notes?: string;
  assignedUserId?: string;
  convertedStudentId?: string;
}

export interface TrialItem {
  id: string;
  enquiryId: string;
  childName: string;
  guardianName: string;
  guardianPhone: string;
  ageGroup: AgeGroup;
  locationId: string;
  locationName: string;
  squadId?: string;
  squadName?: string;
  date: string;
  time: string;
  status: 'confirmed' | 'unconfirmed' | 'attended' | 'missed';
  coachFeedback?: string;
}

interface DbEnquiryRow {
  id: string;
  child_name: string;
  guardian_name: string;
  phone: string;
  email: string | null;
  age_group: AgeGroup;
  source: EnquiryItem['source'];
  status: EnquiryItem['status'];
  received_at: string;
  follow_up_due: string;
  notes: string | null;
  assigned_user_id: string | null;
  converted_student_id: string | null;
}

interface DbTrialRow {
  id: string;
  enquiry_id: string;
  child_name: string;
  guardian_name: string;
  guardian_phone: string;
  age_group: AgeGroup;
  location_id: string;
  location_name: string;
  squad_id: string | null;
  squad_name: string | null;
  trial_date: string;
  trial_time: string;
  status: TrialItem['status'];
  coach_feedback: string | null;
}

function mapEnquiry(row: DbEnquiryRow): EnquiryItem {
  return {
    id: row.id,
    childName: row.child_name,
    guardianName: row.guardian_name,
    phone: row.phone,
    ...(row.email ? { email: row.email } : {}),
    ageGroup: row.age_group,
    source: row.source,
    status: row.status,
    receivedAt: row.received_at,
    followUpDue: row.follow_up_due,
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.assigned_user_id ? { assignedUserId: row.assigned_user_id } : {}),
    ...(row.converted_student_id ? { convertedStudentId: row.converted_student_id } : {}),
  };
}

function mapTrial(row: DbTrialRow): TrialItem {
  return {
    id: row.id,
    enquiryId: row.enquiry_id,
    childName: row.child_name,
    guardianName: row.guardian_name,
    guardianPhone: row.guardian_phone,
    ageGroup: row.age_group,
    locationId: row.location_id,
    locationName: row.location_name,
    ...(row.squad_id ? { squadId: row.squad_id } : {}),
    ...(row.squad_name ? { squadName: row.squad_name } : {}),
    date: row.trial_date,
    time: row.trial_time,
    status: row.status,
    ...(row.coach_feedback ? { coachFeedback: row.coach_feedback } : {}),
  };
}

export async function listEnquiries(
  db: D1Database,
  query: ListEnquiriesQuery,
): Promise<{ items: EnquiryItem[]; total: number; page: number; pageSize: number }> {
  const today = todayIST();
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (query.status) {
    params.push(query.status);
    clauses.push(`status = ?${params.length}`);
  }
  if (query.ageGroup) {
    params.push(query.ageGroup);
    clauses.push(`age_group = ?${params.length}`);
  }
  if (query.overdue === 'true') {
    params.push(today);
    clauses.push(`follow_up_due < ?${params.length} AND status IN ('new', 'contacted')`);
  }
  if (query.q) {
    const pattern = `%${query.q.toLowerCase()}%`;
    params.push(pattern);
    const p = params.length;
    clauses.push(`(LOWER(child_name) LIKE ?${p} OR LOWER(guardian_name) LIKE ?${p} OR phone LIKE ?${p})`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM enquiries ${where}`)
    .bind(...params)
    .first<{ cnt: number }>();
  const total = countRow?.cnt ?? 0;

  const offset = (query.page - 1) * query.limit;
  const rows = await db
    .prepare(
      `SELECT id, child_name, guardian_name, phone, email, age_group, source, status,
              received_at, follow_up_due, notes, assigned_user_id, converted_student_id
       FROM enquiries
       ${where}
       ORDER BY
         CASE WHEN status IN ('new', 'contacted', 'trial-booked') THEN 0 ELSE 1 END ASC,
         follow_up_due ASC,
         received_at DESC
       LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
    )
    .bind(...params, query.limit, offset)
    .all<DbEnquiryRow>();

  return {
    items: (rows.results ?? []).map(mapEnquiry),
    total,
    page: query.page,
    pageSize: query.limit,
  };
}

export async function createEnquiry(
  db: D1Database,
  actor: AuthUser,
  input: CreateEnquiryInput,
  ipAddress: string | null,
): Promise<EnquiryItem> {
  const id = createId('enq');
  const now = nowUTC();

  await db.batch([
    db
      .prepare(
        `INSERT INTO enquiries (
           id, child_name, guardian_name, phone, email, age_group, source, status,
           received_at, follow_up_due, notes, assigned_user_id, converted_student_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'new', ?8, ?9, ?10, ?11, NULL, ?8, ?8)`,
      )
      .bind(
        id,
        input.childName,
        input.guardianName,
        input.phone,
        input.email ?? null,
        input.ageGroup,
        input.source,
        now,
        input.followUpDue,
        input.notes ?? null,
        actor.id,
      ),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'enquiry',
      action: 'enquiry.created',
      entityType: 'enquiry',
      entityId: id,
      summary: `Logged ${input.source} enquiry for ${input.childName} (${input.ageGroup})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const created = await db
    .prepare(
      `SELECT id, child_name, guardian_name, phone, email, age_group, source, status,
              received_at, follow_up_due, notes, assigned_user_id, converted_student_id
       FROM enquiries WHERE id = ?1`,
    )
    .bind(id)
    .first<DbEnquiryRow>();
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created enquiry could not be loaded.');
  return mapEnquiry(created);
}

export async function updateEnquiry(
  db: D1Database,
  actor: AuthUser,
  enquiryId: string,
  input: UpdateEnquiryInput,
  ipAddress: string | null,
): Promise<EnquiryItem> {
  const existing = await db
    .prepare(
      `SELECT id, child_name, guardian_name, phone, email, age_group, source, status,
              received_at, follow_up_due, notes, assigned_user_id, converted_student_id
       FROM enquiries WHERE id = ?1`,
    )
    .bind(enquiryId)
    .first<DbEnquiryRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');

  if (existing.converted_student_id && input.status && input.status !== 'converted') {
    throw new AppError(409, 'CONFLICT', 'Converted enquiries cannot be reverted to an earlier pipeline status.');
  }
  if (input.status === 'converted' && !existing.converted_student_id) {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Use the player conversion flow to mark an enquiry as joined.');
  }

  if (input.assignedUserId) {
    const assignee = await db
      .prepare('SELECT id FROM users WHERE id = ?1 AND is_active = 1')
      .bind(input.assignedUserId)
      .first<{ id: string }>();
    if (!assignee) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Assigned staff member does not exist or is inactive.');
    }
  }

  const now = nowUTC();
  const nextStatus = input.status ?? existing.status;
  const nextDue = input.followUpDue ?? existing.follow_up_due;
  const nextNotes = input.notes !== undefined ? input.notes : existing.notes;
  const nextAssigned = input.assignedUserId !== undefined ? input.assignedUserId : existing.assigned_user_id;

  await db.batch([
    db
      .prepare(
        `UPDATE enquiries
         SET status = ?1, follow_up_due = ?2, notes = ?3, assigned_user_id = ?4, updated_at = ?5
         WHERE id = ?6`,
      )
      .bind(nextStatus, nextDue, nextNotes, nextAssigned, now, enquiryId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'enquiry',
      action: 'enquiry.updated',
      entityType: 'enquiry',
      entityId: enquiryId,
      summary: `Updated enquiry for ${existing.child_name} (${nextStatus})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const updated = await db
    .prepare(
      `SELECT id, child_name, guardian_name, phone, email, age_group, source, status,
              received_at, follow_up_due, notes, assigned_user_id, converted_student_id
       FROM enquiries WHERE id = ?1`,
    )
    .bind(enquiryId)
    .first<DbEnquiryRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated enquiry could not be loaded.');
  return mapEnquiry(updated);
}

export async function convertEnquiryToPlayer(
  db: D1Database,
  actor: AuthUser,
  enquiryId: string,
  input: ConvertEnquiryInput,
  ipAddress: string | null,
): Promise<{ player: PlayerListItem; enquiry: EnquiryItem }> {
  const existing = await db
    .prepare(
      `SELECT id, child_name, guardian_name, phone, email, age_group, source, status,
              received_at, follow_up_due, notes, assigned_user_id, converted_student_id
       FROM enquiries WHERE id = ?1`,
    )
    .bind(enquiryId)
    .first<DbEnquiryRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
  if (existing.converted_student_id || existing.status === 'converted') {
    throw new AppError(409, 'CONFLICT', 'This enquiry has already been converted into a player record.');
  }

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
        `SELECT id, first_name, last_name FROM students
         WHERE LOWER(first_name) = LOWER(?1) AND LOWER(last_name) = LOWER(?2)
           AND date_of_birth = ?3 AND archived_at IS NULL`,
      )
      .bind(input.firstName, input.lastName, input.dateOfBirth)
      .first<{ id: string; first_name: string; last_name: string }>(),
  ]);

  if (!squad) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active squad.', { squadId: 'Invalid or inactive squad.' });
  if (!batch) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active training batch.', { batchId: 'Invalid or inactive batch.' });
  if (duplicate) {
    throw new AppError(409, 'CONFLICT', `${duplicate.first_name} ${duplicate.last_name} with this date of birth is already registered.`);
  }

  const now = nowUTC();
  const studentId = createId('stu');
  const guardianId = createId('grd');
  const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM students').first<{ cnt: number }>();
  const seqNum = (countRow?.cnt ?? 0) + 1;
  const year = today.slice(0, 4);
  const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
  const academyCode = `FAM-${year}-${String(seqNum).padStart(4, '0')}-${suffix}`;

  await db.batch([
    db
      .prepare(
        `INSERT INTO students (
           id, academy_code, first_name, last_name, date_of_birth, status, registration_status,
           preferred_position, joined_on, archived_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, 'trial', 'documents-pending', ?6, ?7, NULL, ?8, ?8)`,
      )
      .bind(studentId, academyCode, input.firstName, input.lastName, input.dateOfBirth, input.preferredPosition ?? null, today, now),
    db
      .prepare(
        `INSERT INTO guardians (
           id, name, phone, alternate_phone, email, whatsapp_opt_in, archived_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, NULL, ?4, 1, NULL, ?5, ?5)`,
      )
      .bind(guardianId, existing.guardian_name, existing.phone, existing.email, now),
    db
      .prepare(
        `INSERT INTO student_guardians (
           student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at
         ) VALUES (?1, ?2, ?3, 1, 1, ?4, ?4)`,
      )
      .bind(studentId, guardianId, input.guardianRelation, now),
    db
      .prepare(
        `INSERT INTO student_enrollments (
           id, student_id, squad_id, batch_id, effective_from, effective_to, change_reason, changed_by_user_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, 'Converted from enquiry', ?6, ?7, ?7)`,
      )
      .bind(createId('enr'), studentId, input.squadId, input.batchId, today, actor.id, now),
    db
      .prepare(
        `UPDATE enquiries
         SET status = 'converted', converted_student_id = ?1, updated_at = ?2
         WHERE id = ?3`,
      )
      .bind(studentId, now, enquiryId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'enquiry',
      action: 'enquiry.converted',
      entityType: 'enquiry',
      entityId: enquiryId,
      summary: `Converted ${existing.child_name} into player ${input.firstName} ${input.lastName} (${squad.name})`,
      metadata: { studentId, academyCode, squadId: input.squadId, batchId: input.batchId },
      ipAddress,
      createdAt: now,
    }),
  ]);

  const [playerRow, updatedEnquiry] = await Promise.all([
    db.prepare(`${STUDENT_SELECT_SQL} WHERE st.id = ?1`).bind(studentId).first<DbStudentRow>(),
    db
      .prepare(
        `SELECT id, child_name, guardian_name, phone, email, age_group, source, status,
                received_at, follow_up_due, notes, assigned_user_id, converted_student_id
         FROM enquiries WHERE id = ?1`,
      )
      .bind(enquiryId)
      .first<DbEnquiryRow>(),
  ]);

  if (!playerRow || !updatedEnquiry) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Converted records could not be loaded.');
  }

  return { player: mapStudentRow(playerRow), enquiry: mapEnquiry(updatedEnquiry) };
}

/* ---------- Trial Bookings ---------- */

const TRIAL_SELECT_SQL = `
  SELECT
    tb.id, tb.enquiry_id, enq.child_name, enq.guardian_name, enq.phone AS guardian_phone,
    enq.age_group, tb.location_id, loc.name AS location_name, tb.squad_id, sq.name AS squad_name,
    tb.trial_date, tb.trial_time, tb.status, tb.coach_feedback
  FROM trial_bookings tb
  JOIN enquiries enq ON enq.id = tb.enquiry_id
  JOIN locations loc ON loc.id = tb.location_id
  LEFT JOIN squads sq ON sq.id = tb.squad_id
`;

export async function listTrials(db: D1Database, query: ListTrialsQuery): Promise<TrialItem[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (query.date) {
    params.push(query.date);
    clauses.push(`tb.trial_date = ?${params.length}`);
  }
  if (query.status) {
    params.push(query.status);
    clauses.push(`tb.status = ?${params.length}`);
  }
  if (query.locationId) {
    params.push(query.locationId);
    clauses.push(`tb.location_id = ?${params.length}`);
  }
  if (query.enquiryId) {
    params.push(query.enquiryId);
    clauses.push(`tb.enquiry_id = ?${params.length}`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db
    .prepare(
      `${TRIAL_SELECT_SQL}
       ${where}
       ORDER BY tb.trial_date DESC, tb.trial_time ASC
       LIMIT 100`,
    )
    .bind(...params)
    .all<DbTrialRow>();

  return (rows.results ?? []).map(mapTrial);
}

export async function createTrial(
  db: D1Database,
  actor: AuthUser,
  input: CreateTrialInput,
  ipAddress: string | null,
): Promise<TrialItem> {
  const [enquiry, location, squad] = await Promise.all([
    db.prepare('SELECT id, child_name, status FROM enquiries WHERE id = ?1').bind(input.enquiryId).first<{ id: string; child_name: string; status: string }>(),
    db.prepare('SELECT id, name FROM locations WHERE id = ?1 AND is_active = 1').bind(input.locationId).first<{ id: string; name: string }>(),
    input.squadId
      ? db.prepare('SELECT id FROM squads WHERE id = ?1 AND is_active = 1').bind(input.squadId).first<{ id: string }>()
      : Promise.resolve(null),
  ]);

  if (!enquiry) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
  if (enquiry.status === 'converted') {
    throw new AppError(409, 'CONFLICT', 'Cannot schedule a trial for an already converted player.');
  }
  if (!location) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active training ground.', { locationId: 'Invalid ground.' });
  if (input.squadId && !squad) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selected squad does not exist or is inactive.', { squadId: 'Invalid squad.' });
  }

  const id = createId('trl');
  const now = nowUTC();

  await db.batch([
    db
      .prepare(
        `INSERT INTO trial_bookings (
           id, enquiry_id, location_id, squad_id, trial_date, trial_time, status, coach_feedback, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'unconfirmed', NULL, ?7, ?7)`,
      )
      .bind(id, input.enquiryId, input.locationId, input.squadId ?? null, input.date, input.time, now),
    db
      .prepare(
        `UPDATE enquiries SET status = 'trial-booked', updated_at = ?1 WHERE id = ?2 AND status IN ('new', 'contacted', 'closed')`,
      )
      .bind(now, input.enquiryId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'enquiry',
      action: 'trial.booked',
      entityType: 'trial_booking',
      entityId: id,
      summary: `Scheduled trial for ${enquiry.child_name} on ${input.date} at ${location.name}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const created = await db.prepare(`${TRIAL_SELECT_SQL} WHERE tb.id = ?1`).bind(id).first<DbTrialRow>();
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created trial booking could not be loaded.');
  return mapTrial(created);
}

export async function updateTrial(
  db: D1Database,
  actor: AuthUser,
  trialId: string,
  input: UpdateTrialInput,
  ipAddress: string | null,
): Promise<TrialItem> {
  const existing = await db.prepare(`${TRIAL_SELECT_SQL} WHERE tb.id = ?1`).bind(trialId).first<DbTrialRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Trial booking not found.');

  if (input.locationId) {
    const loc = await db.prepare('SELECT id FROM locations WHERE id = ?1 AND is_active = 1').bind(input.locationId).first<{ id: string }>();
    if (!loc) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active training ground.');
  }
  if (input.squadId) {
    const sq = await db.prepare('SELECT id FROM squads WHERE id = ?1 AND is_active = 1').bind(input.squadId).first<{ id: string }>();
    if (!sq) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active squad.');
  }

  const now = nowUTC();
  const nextStatus = input.status ?? existing.status;
  const nextDate = input.date ?? existing.trial_date;
  const nextTime = input.time ?? existing.trial_time;
  const nextLoc = input.locationId ?? existing.location_id;
  const nextSquad = input.squadId !== undefined ? input.squadId : existing.squad_id;
  const nextFeedback = input.coachFeedback !== undefined ? input.coachFeedback : existing.coach_feedback;

  await db.batch([
    db
      .prepare(
        `UPDATE trial_bookings
         SET status = ?1, trial_date = ?2, trial_time = ?3, location_id = ?4, squad_id = ?5, coach_feedback = ?6, updated_at = ?7
         WHERE id = ?8`,
      )
      .bind(nextStatus, nextDate, nextTime, nextLoc, nextSquad, nextFeedback, now, trialId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'enquiry',
      action: 'trial.updated',
      entityType: 'trial_booking',
      entityId: trialId,
      summary: `Updated trial for ${existing.child_name} (${nextStatus})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const updated = await db.prepare(`${TRIAL_SELECT_SQL} WHERE tb.id = ?1`).bind(trialId).first<DbTrialRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated trial booking could not be loaded.');
  return mapTrial(updated);
}
