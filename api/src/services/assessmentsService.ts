import type { AuthUser } from '../env.js';
import { nowUTC } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import type {
  CreateAssessmentInput,
  ListAssessmentsQuery,
  UpdateAssessmentInput,
} from '../schemas/assessments.js';
import { buildAuditStatement } from './audit.js';

export interface PlayerAssessmentItem {
  id: string;
  studentId: string;
  academyCode: string;
  playerName: string;
  squadId: string;
  squadName: string;
  coachId: string;
  coachName: string;
  termLabel: string;
  assessedOn: string;
  technicalScore: number | null;
  tacticalScore: number | null;
  physicalScore: number | null;
  attitudeScore: number | null;
  strengths?: string;
  areasToImprove?: string;
  sharedWithGuardianAt?: string;
}

interface DbAssessmentRow {
  id: string;
  student_id: string;
  academy_code: string;
  player_name: string;
  squad_id: string;
  squad_name: string;
  coach_id: string;
  coach_name: string;
  term_label: string;
  assessed_on: string;
  technical_score: number | null;
  tactical_score: number | null;
  physical_score: number | null;
  attitude_score: number | null;
  strengths: string | null;
  areas_to_improve: string | null;
  shared_with_guardian_at: string | null;
}

function mapAssessment(r: DbAssessmentRow): PlayerAssessmentItem {
  return {
    id: r.id,
    studentId: r.student_id,
    academyCode: r.academy_code,
    playerName: r.player_name,
    squadId: r.squad_id,
    squadName: r.squad_name,
    coachId: r.coach_id,
    coachName: r.coach_name,
    termLabel: r.term_label,
    assessedOn: r.assessed_on,
    technicalScore: r.technical_score,
    tacticalScore: r.tactical_score,
    physicalScore: r.physical_score,
    attitudeScore: r.attitude_score,
    ...(r.strengths ? { strengths: r.strengths } : {}),
    ...(r.areas_to_improve ? { areasToImprove: r.areas_to_improve } : {}),
    ...(r.shared_with_guardian_at ? { sharedWithGuardianAt: r.shared_with_guardian_at } : {}),
  };
}

function assertCoachSquad(auth: AuthUser, squadId: string): void {
  if (auth.role === 'coach' && !auth.squadIds.includes(squadId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only assess players in your assigned squads.');
  }
}

const ASSESSMENT_SELECT_SQL = `
  SELECT
    pa.id, pa.student_id, st.academy_code,
    (st.first_name || ' ' || st.last_name) AS player_name,
    pa.squad_id, sq.name AS squad_name,
    pa.coach_id, u.name AS coach_name,
    pa.term_label, pa.assessed_on,
    pa.technical_score, pa.tactical_score, pa.physical_score, pa.attitude_score,
    pa.strengths, pa.areas_to_improve, pa.shared_with_guardian_at
  FROM player_assessments pa
  JOIN students st ON st.id = pa.student_id
  JOIN squads sq ON sq.id = pa.squad_id
  JOIN users u ON u.id = pa.coach_id
`;

export async function listAssessments(db: D1Database, auth: AuthUser, query: ListAssessmentsQuery) {
  if (query.squadId) {
    assertCoachSquad(auth, query.squadId);
  }

  const clauses: string[] = ['st.archived_at IS NULL'];
  const params: unknown[] = [];

  if (auth.role === 'coach') {
    if (auth.squadIds.length === 0) {
      return { items: [] as PlayerAssessmentItem[], total: 0, page: query.page, pageSize: query.limit };
    }
    const placeholders = auth.squadIds.map((_, i) => `?${params.length + i + 1}`).join(', ');
    params.push(...auth.squadIds);
    clauses.push(`pa.squad_id IN (${placeholders})`);
  }

  if (query.squadId) {
    params.push(query.squadId);
    clauses.push(`pa.squad_id = ?${params.length}`);
  }
  if (query.studentId) {
    params.push(query.studentId);
    clauses.push(`pa.student_id = ?${params.length}`);
  }
  if (query.termLabel) {
    params.push(query.termLabel);
    clauses.push(`pa.term_label = ?${params.length}`);
  }

  const where = `WHERE ${clauses.join(' AND ')}`;
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM player_assessments pa
         JOIN students st ON st.id = pa.student_id
         ${where}`,
      )
      .bind(...params)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `${ASSESSMENT_SELECT_SQL}
         ${where}
         ORDER BY pa.assessed_on DESC, pa.created_at DESC
         LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
      )
      .bind(...params, query.limit, offset)
      .all<DbAssessmentRow>(),
  ]);

  return {
    items: (rows.results ?? []).map(mapAssessment),
    total: countRow?.cnt ?? 0,
    page: query.page,
    pageSize: query.limit,
  };
}

export async function createAssessment(
  db: D1Database,
  auth: AuthUser,
  input: CreateAssessmentInput,
  ipAddress: string | null,
): Promise<PlayerAssessmentItem> {
  const student = await db
    .prepare(
      `SELECT st.id, st.first_name, st.last_name, se.squad_id
       FROM students st
       JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
       WHERE st.id = ?1 AND st.archived_at IS NULL`,
    )
    .bind(input.studentId)
    .first<{ id: string; first_name: string; last_name: string; squad_id: string }>();

  if (!student) throw new AppError(404, 'NOT_FOUND', 'Player not found.');
  assertCoachSquad(auth, student.squad_id);

  const id = createId('ass');
  const now = nowUTC();

  await db.batch([
    db
      .prepare(
        `INSERT INTO player_assessments (
           id, student_id, squad_id, coach_id, term_label, assessed_on,
           technical_score, tactical_score, physical_score, attitude_score,
           strengths, areas_to_improve, shared_with_guardian_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL, ?13, ?13)`,
      )
      .bind(
        id,
        input.studentId,
        student.squad_id,
        auth.id,
        input.termLabel,
        input.assessedOn,
        input.technicalScore ?? null,
        input.tacticalScore ?? null,
        input.physicalScore ?? null,
        input.attitudeScore ?? null,
        input.strengths ?? null,
        input.areasToImprove ?? null,
        now,
      ),
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'player',
      action: 'assessment.created',
      entityType: 'player_assessment',
      entityId: id,
      summary: `Recorded ${input.termLabel} assessment for ${student.first_name} ${student.last_name}`,
      metadata: { studentId: input.studentId, squadId: student.squad_id },
      ipAddress,
      createdAt: now,
    }),
  ]);

  const created = await db.prepare(`${ASSESSMENT_SELECT_SQL} WHERE pa.id = ?1`).bind(id).first<DbAssessmentRow>();
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created assessment could not be loaded.');
  return mapAssessment(created);
}

export async function updateAssessment(
  db: D1Database,
  auth: AuthUser,
  assessmentId: string,
  input: UpdateAssessmentInput,
  ipAddress: string | null,
): Promise<PlayerAssessmentItem> {
  const existing = await db.prepare(`${ASSESSMENT_SELECT_SQL} WHERE pa.id = ?1`).bind(assessmentId).first<DbAssessmentRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Assessment not found.');
  assertCoachSquad(auth, existing.squad_id);

  const now = nowUTC();
  const nextTerm = input.termLabel ?? existing.term_label;
  const nextDate = input.assessedOn ?? existing.assessed_on;
  const nextTech = input.technicalScore !== undefined ? input.technicalScore : existing.technical_score;
  const nextTact = input.tacticalScore !== undefined ? input.tacticalScore : existing.tactical_score;
  const nextPhys = input.physicalScore !== undefined ? input.physicalScore : existing.physical_score;
  const nextAtt = input.attitudeScore !== undefined ? input.attitudeScore : existing.attitude_score;
  const nextStrengths = input.strengths !== undefined ? input.strengths : existing.strengths;
  const nextImprove = input.areasToImprove !== undefined ? input.areasToImprove : existing.areas_to_improve;
  const nextShared =
    input.shareWithGuardian === undefined
      ? existing.shared_with_guardian_at
      : input.shareWithGuardian
        ? existing.shared_with_guardian_at ?? now
        : null;

  await db.batch([
    db
      .prepare(
        `UPDATE player_assessments
         SET term_label = ?1, assessed_on = ?2, technical_score = ?3, tactical_score = ?4,
             physical_score = ?5, attitude_score = ?6, strengths = ?7, areas_to_improve = ?8,
             shared_with_guardian_at = ?9, updated_at = ?10
         WHERE id = ?11`,
      )
      .bind(nextTerm, nextDate, nextTech, nextTact, nextPhys, nextAtt, nextStrengths, nextImprove, nextShared, now, assessmentId),
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'player',
      action: 'assessment.updated',
      entityType: 'player_assessment',
      entityId: assessmentId,
      summary: `Updated assessment for ${existing.player_name} (${nextTerm})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const updated = await db.prepare(`${ASSESSMENT_SELECT_SQL} WHERE pa.id = ?1`).bind(assessmentId).first<DbAssessmentRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated assessment could not be loaded.');
  return mapAssessment(updated);
}
