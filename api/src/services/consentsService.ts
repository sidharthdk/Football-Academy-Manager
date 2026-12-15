import type { AuthUser } from '../env.js';
import { addDays, nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import { sha256Hex } from '../lib/tokens.js';
import type {
  CreateConsentRequestInput,
  ListConsentsQuery,
  SubmitPublicConsentInput,
} from '../schemas/consents.js';
import { buildAuditStatement } from './audit.js';

export interface ConsentChoiceDefinition {
  key: string;
  label: string;
  required: boolean;
}

export interface ConsentTemplateItem {
  id: string;
  formType: 'registration' | 'medical-consent' | 'photo-consent' | 'travel-consent';
  purpose: string;
  version: string;
  title: string;
  bodyText: string;
  choicesSchema: ConsentChoiceDefinition[];
}

export interface ConsentRecordItem {
  id: string;
  studentId: string;
  academyCode: string;
  playerName: string;
  squadName: string;
  guardianId?: string;
  guardianName: string;
  guardianPhone: string;
  templateId: string;
  templateTitle: string;
  formType: ConsentTemplateItem['formType'];
  purpose: string;
  formVersion: string;
  sentOn: string;
  expiresAt: string;
  status: 'pending' | 'granted' | 'declined' | 'withdrawn' | 'expired';
  explicitChoices?: Record<string, boolean>;
  guardianRelation?: 'Father' | 'Mother' | 'Guardian';
  signerName?: string;
  signedAt?: string;
  withdrawnAt?: string;
  withdrawalReason?: string;
}

interface DbConsentRow {
  id: string;
  student_id: string;
  academy_code: string;
  player_name: string;
  squad_name: string;
  guardian_id: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  template_id: string;
  template_title: string;
  form_type: ConsentTemplateItem['formType'];
  purpose: string;
  form_version: string;
  sent_on: string;
  expires_at: string;
  status: ConsentRecordItem['status'];
  explicit_choices_json: string | null;
  guardian_relation: 'Father' | 'Mother' | 'Guardian' | null;
  signer_name: string | null;
  signed_at: string | null;
  withdrawn_at: string | null;
  withdrawal_reason: string | null;
}

function mapConsentRow(r: DbConsentRow): ConsentRecordItem {
  return {
    id: r.id,
    studentId: r.student_id,
    academyCode: r.academy_code,
    playerName: r.player_name,
    squadName: r.squad_name,
    ...(r.guardian_id ? { guardianId: r.guardian_id } : {}),
    guardianName: r.guardian_name ?? 'Unassigned',
    guardianPhone: r.guardian_phone ?? '',
    templateId: r.template_id,
    templateTitle: r.template_title,
    formType: r.form_type,
    purpose: r.purpose,
    formVersion: r.form_version,
    sentOn: r.sent_on,
    expiresAt: r.expires_at,
    status: r.status,
    ...(r.explicit_choices_json
      ? { explicitChoices: JSON.parse(r.explicit_choices_json) as Record<string, boolean> }
      : {}),
    ...(r.guardian_relation ? { guardianRelation: r.guardian_relation } : {}),
    ...(r.signer_name ? { signerName: r.signer_name } : {}),
    ...(r.signed_at ? { signedAt: r.signed_at } : {}),
    ...(r.withdrawn_at ? { withdrawnAt: r.withdrawn_at } : {}),
    ...(r.withdrawal_reason ? { withdrawalReason: r.withdrawal_reason } : {}),
  };
}

function generateRawToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const CONSENT_SELECT_SQL = `
  SELECT
    cr.id, cr.student_id, st.academy_code,
    (st.first_name || ' ' || st.last_name) AS player_name,
    sq.name AS squad_name,
    cr.guardian_id,
    COALESCE(g.name, pg.name) AS guardian_name,
    COALESCE(g.phone, pg.phone) AS guardian_phone,
    cr.template_id, ct.title AS template_title,
    cr.form_type, cr.purpose, cr.form_version,
    cr.sent_on, cr.expires_at, cr.status,
    cr.explicit_choices_json, cr.guardian_relation, cr.signer_name,
    cr.signed_at, cr.withdrawn_at, cr.withdrawal_reason
  FROM consent_records cr
  JOIN students st ON st.id = cr.student_id
  JOIN consent_templates ct ON ct.id = cr.template_id
  JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
  JOIN squads sq ON sq.id = se.squad_id
  LEFT JOIN guardians g ON g.id = cr.guardian_id
  LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
  LEFT JOIN guardians pg ON pg.id = sg.guardian_id
`;

export async function listConsentTemplates(db: D1Database): Promise<ConsentTemplateItem[]> {
  const res = await db
    .prepare(
      `SELECT id, form_type, purpose, version, title, body_text, choices_schema_json
       FROM consent_templates
       WHERE is_active = 1
       ORDER BY form_type ASC, version DESC`,
    )
    .all<{
      id: string;
      form_type: ConsentTemplateItem['formType'];
      purpose: string;
      version: string;
      title: string;
      body_text: string;
      choices_schema_json: string;
    }>();

  return (res.results ?? []).map((r) => ({
    id: r.id,
    formType: r.form_type,
    purpose: r.purpose,
    version: r.version,
    title: r.title,
    bodyText: r.body_text,
    choicesSchema: JSON.parse(r.choices_schema_json) as ConsentChoiceDefinition[],
  }));
}

export async function listConsentRecords(db: D1Database, query: ListConsentsQuery) {
  const clauses: string[] = ['st.archived_at IS NULL'];
  const params: unknown[] = [];

  if (query.status) {
    params.push(query.status);
    clauses.push(`cr.status = ?${params.length}`);
  }
  if (query.formType) {
    params.push(query.formType);
    clauses.push(`cr.form_type = ?${params.length}`);
  }
  if (query.studentId) {
    params.push(query.studentId);
    clauses.push(`cr.student_id = ?${params.length}`);
  }
  if (query.q) {
    const pattern = `%${query.q.toLowerCase()}%`;
    params.push(pattern);
    const p = params.length;
    clauses.push(
      `(LOWER(st.first_name || ' ' || st.last_name) LIKE ?${p} OR LOWER(st.academy_code) LIKE ?${p} OR LOWER(ct.title) LIKE ?${p})`,
    );
  }

  const where = `WHERE ${clauses.join(' AND ')}`;
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM consent_records cr
         JOIN students st ON st.id = cr.student_id
         JOIN consent_templates ct ON ct.id = cr.template_id
         ${where}`,
      )
      .bind(...params)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `${CONSENT_SELECT_SQL}
         ${where}
         ORDER BY
           CASE WHEN cr.status = 'pending' THEN 0 ELSE 1 END ASC,
           cr.sent_on DESC,
           cr.created_at DESC
         LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
      )
      .bind(...params, query.limit, offset)
      .all<DbConsentRow>(),
  ]);

  return {
    items: (rows.results ?? []).map(mapConsentRow),
    total: countRow?.cnt ?? 0,
    page: query.page,
    pageSize: query.limit,
  };
}

export async function createConsentRequest(
  db: D1Database,
  actor: AuthUser,
  input: CreateConsentRequestInput,
  ipAddress: string | null,
): Promise<{ record: ConsentRecordItem; sharePath: string }> {
  const [student, template, linkedGuardian] = await Promise.all([
    db.prepare('SELECT id, first_name, last_name FROM students WHERE id = ?1 AND archived_at IS NULL').bind(input.studentId).first<{ id: string; first_name: string; last_name: string }>(),
    db
      .prepare('SELECT id, form_type, purpose, version, title, body_text FROM consent_templates WHERE id = ?1 AND is_active = 1')
      .bind(input.templateId)
      .first<{
        id: string;
        form_type: ConsentTemplateItem['formType'];
        purpose: string;
        version: string;
        title: string;
        body_text: string;
      }>(),
    input.guardianId
      ? db
          .prepare('SELECT guardian_id FROM student_guardians WHERE student_id = ?1 AND guardian_id = ?2')
          .bind(input.studentId, input.guardianId)
          .first<{ guardian_id: string }>()
      : db
          .prepare('SELECT guardian_id FROM student_guardians WHERE student_id = ?1 AND is_primary = 1')
          .bind(input.studentId)
          .first<{ guardian_id: string }>(),
  ]);

  if (!student) throw new AppError(404, 'NOT_FOUND', 'Player not found.');
  if (!template) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active consent template.', { templateId: 'Invalid template.' });
  if (input.guardianId && !linkedGuardian) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selected guardian is not linked to this player.');
  }

  const rawToken = generateRawToken();
  const tokenHash = await sha256Hex(rawToken);
  const recordId = createId('cns');
  const today = todayIST();
  const now = nowUTC();
  const expiresDate = addDays(today, input.expiresInDays);
  const expiresAt = `${expiresDate}T23:59:59.000Z`;

  await db.batch([
    db
      .prepare(
        `INSERT INTO consent_records (
           id, student_id, guardian_id, template_id, form_type, purpose, form_version,
           consent_text_snapshot, token_hash, sent_on, expires_at, status, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'pending', ?12, ?12)`,
      )
      .bind(
        recordId,
        input.studentId,
        linkedGuardian?.guardian_id ?? null,
        template.id,
        template.form_type,
        template.purpose,
        template.version,
        template.body_text,
        tokenHash,
        today,
        expiresAt,
        now,
      ),
    db
      .prepare(
        `INSERT INTO consent_events (
           id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at
         ) VALUES (?1, ?2, 'sent', 'staff', ?3, NULL, NULL, ?4, NULL, ?5)`,
      )
      .bind(createId('cev'), recordId, actor.id, ipAddress, now),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'form',
      action: 'consent.sent',
      entityType: 'consent_record',
      entityId: recordId,
      summary: `Sent ${template.title} (${template.version}) for ${student.first_name} ${student.last_name}`,
      metadata: { studentId: input.studentId, templateId: template.id, expiresAt },
      ipAddress,
      createdAt: now,
    }),
  ]);

  const created = await db.prepare(`${CONSENT_SELECT_SQL} WHERE cr.id = ?1`).bind(recordId).first<DbConsentRow>();
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created consent request could not be loaded.');
  return { record: mapConsentRow(created), sharePath: `/consent/${rawToken}` };
}

export async function listConsentEvents(db: D1Database, consentId: string) {
  const exists = await db.prepare('SELECT id FROM consent_records WHERE id = ?1').bind(consentId).first<{ id: string }>();
  if (!exists) throw new AppError(404, 'NOT_FOUND', 'Consent record not found.');

  const res = await db
    .prepare(
      `SELECT id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, created_at
       FROM consent_events
       WHERE consent_record_id = ?1
       ORDER BY created_at DESC, id DESC`,
    )
    .bind(consentId)
    .all<{
      id: string;
      event_type: 'sent' | 'viewed' | 'granted' | 'declined' | 'withdrawn' | 'expired';
      actor_type: 'guardian' | 'staff' | 'system';
      actor_id: string | null;
      choices_snapshot_json: string | null;
      reason: string | null;
      ip_address: string | null;
      created_at: string;
    }>();

  return (res.results ?? []).map((e) => ({
    id: e.id,
    eventType: e.event_type,
    actorType: e.actor_type,
    ...(e.actor_id ? { actorId: e.actor_id } : {}),
    ...(e.choices_snapshot_json
      ? { choicesSnapshot: JSON.parse(e.choices_snapshot_json) as Record<string, boolean> }
      : {}),
    ...(e.reason ? { reason: e.reason } : {}),
    ...(e.ip_address ? { ipAddress: e.ip_address } : {}),
    createdAt: e.created_at,
  }));
}

export async function withdrawConsentRecord(
  db: D1Database,
  actor: AuthUser,
  consentId: string,
  reason: string,
  ipAddress: string | null,
): Promise<ConsentRecordItem> {
  const existing = await db
    .prepare('SELECT id, status FROM consent_records WHERE id = ?1')
    .bind(consentId)
    .first<{ id: string; status: ConsentRecordItem['status'] }>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Consent record not found.');
  if (existing.status !== 'granted') {
    throw new AppError(409, 'CONFLICT', 'Only granted consents can be withdrawn.');
  }

  const now = nowUTC();
  const batchRes = await db.batch([
    db
      .prepare(
        `UPDATE consent_records
         SET status = 'withdrawn', withdrawn_at = ?1, withdrawal_reason = ?2, withdrawn_by_user_id = ?3, updated_at = ?1
         WHERE id = ?4 AND status = 'granted'`,
      )
      .bind(now, reason, actor.id, consentId),
    db
      .prepare(
        `INSERT INTO consent_events (
           id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at
         ) VALUES (?1, ?2, 'withdrawn', 'staff', ?3, NULL, ?4, ?5, NULL, ?6)`,
      )
      .bind(createId('cev'), consentId, actor.id, reason, ipAddress, now),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'form',
      action: 'consent.withdrawn',
      entityType: 'consent_record',
      entityId: consentId,
      summary: `Withdrew consent record ${consentId}: ${reason}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  if (batchRes[0]?.meta.changes !== 1) {
    throw new AppError(409, 'CONFLICT', 'Consent record is no longer in granted state.');
  }

  const updated = await db.prepare(`${CONSENT_SELECT_SQL} WHERE cr.id = ?1`).bind(consentId).first<DbConsentRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated consent record could not be loaded.');
  return mapConsentRow(updated);
}

/* ---------- Public Token-Gated Guardian Endpoints ---------- */

interface DbPublicConsentRow {
  id: string;
  first_name: string;
  squad_name: string;
  form_type: ConsentTemplateItem['formType'];
  purpose: string;
  form_version: string;
  title: string;
  consent_text_snapshot: string;
  choices_schema_json: string;
  status: ConsentRecordItem['status'];
  expires_at: string;
  signed_at: string | null;
  signer_name: string | null;
}

async function getAcademyName(db: D1Database): Promise<string> {
  const row = await db
    .prepare("SELECT value_json FROM academy_settings WHERE key = 'academy_name'")
    .first<{ value_json: string }>();
  if (!row) return 'Chennai Football Academy';
  try {
    return JSON.parse(row.value_json) as string;
  } catch {
    return 'Chennai Football Academy';
  }
}

export async function getPublicConsentByToken(
  db: D1Database,
  rawToken: string,
  ipAddress: string | null,
  userAgent: string | null,
) {
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT
         cr.id, st.first_name, sq.name AS squad_name,
         cr.form_type, cr.purpose, cr.form_version, ct.title,
         cr.consent_text_snapshot, ct.choices_schema_json,
         cr.status, cr.expires_at, cr.signed_at, cr.signer_name
       FROM consent_records cr
       JOIN students st ON st.id = cr.student_id
       JOIN consent_templates ct ON ct.id = cr.template_id
       JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
       JOIN squads sq ON sq.id = se.squad_id
       WHERE cr.token_hash = ?1 AND st.archived_at IS NULL`,
    )
    .bind(tokenHash)
    .first<DbPublicConsentRow>();

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'This consent link is invalid or no longer available.');
  }

  const now = nowUTC();
  if (row.status === 'pending' && row.expires_at < now) {
    await db.batch([
      db.prepare(`UPDATE consent_records SET status = 'expired', updated_at = ?1 WHERE id = ?2 AND status = 'pending'`).bind(now, row.id),
      db
        .prepare(
          `INSERT INTO consent_events (
             id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at
           ) VALUES (?1, ?2, 'expired', 'system', NULL, NULL, 'Consent link expired', ?3, ?4, ?5)`,
        )
        .bind(createId('cev'), row.id, ipAddress, userAgent, now),
    ]);
    throw new AppError(410, 'CONFLICT', 'This consent link has expired. Ask academy staff to send a fresh link.');
  }

  if (row.status === 'expired') {
    throw new AppError(410, 'CONFLICT', 'This consent link has expired. Ask academy staff to send a fresh link.');
  }

  if (row.status === 'pending') {
    await db
      .prepare(
        `INSERT INTO consent_events (
           id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at
         ) VALUES (?1, ?2, 'viewed', 'guardian', NULL, NULL, NULL, ?3, ?4, ?5)`,
      )
      .bind(createId('cev'), row.id, ipAddress, userAgent, now)
      .run();
  }

  const academyName = await getAcademyName(db);
  return {
    academyName,
    playerFirstName: row.first_name,
    squadName: row.squad_name,
    formType: row.form_type,
    purpose: row.purpose,
    formVersion: row.form_version,
    title: row.title,
    consentTextSnapshot: row.consent_text_snapshot,
    choicesSchema: JSON.parse(row.choices_schema_json) as ConsentChoiceDefinition[],
    status: row.status,
    expiresAt: row.expires_at,
    ...(row.signed_at ? { signedAt: row.signed_at } : {}),
    ...(row.signer_name ? { signerName: row.signer_name } : {}),
  };
}

export async function submitPublicConsentByToken(
  db: D1Database,
  rawToken: string,
  input: SubmitPublicConsentInput,
  ipAddress: string | null,
  userAgent: string | null,
) {
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT
         cr.id, cr.guardian_id, cr.status, cr.expires_at, cr.form_type,
         ct.title, ct.choices_schema_json
       FROM consent_records cr
       JOIN consent_templates ct ON ct.id = cr.template_id
       JOIN students st ON st.id = cr.student_id
       WHERE cr.token_hash = ?1 AND st.archived_at IS NULL`,
    )
    .bind(tokenHash)
    .first<{
      id: string;
      guardian_id: string | null;
      status: ConsentRecordItem['status'];
      expires_at: string;
      form_type: ConsentTemplateItem['formType'];
      title: string;
      choices_schema_json: string;
    }>();

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'This consent link is invalid.');
  }

  const now = nowUTC();
  if (row.expires_at < now || row.status === 'expired') {
    throw new AppError(410, 'CONFLICT', 'This consent link has expired.');
  }
  if (row.status !== 'pending') {
    throw new AppError(409, 'CONFLICT', `This consent request has already been ${row.status}.`);
  }

  const choicesSchema = JSON.parse(row.choices_schema_json) as ConsentChoiceDefinition[];
  if (input.decision === 'granted') {
    for (const choice of choicesSchema) {
      if (choice.required && input.explicitChoices[choice.key] !== true) {
        throw new AppError(400, 'VALIDATION_ERROR', `Please accept "${choice.label}" to grant consent.`, {
          explicitChoices: 'All required consent acknowledgements must be checked.',
        });
      }
    }
  }

  const normalizedChoices: Record<string, boolean> = {};
  for (const choice of choicesSchema) {
    normalizedChoices[choice.key] = input.explicitChoices[choice.key] === true;
  }
  const choicesJson = JSON.stringify(normalizedChoices);

  const res = await db.batch([
    db
      .prepare(
        `UPDATE consent_records
         SET
           status = ?1,
           explicit_choices_json = ?2,
           guardian_relation = ?3,
           signer_name = ?4,
           signer_phone_snapshot = ?5,
           verification_method = 'link_token',
           signed_at = ?6,
           signer_ip = ?7,
           signer_user_agent = ?8,
           updated_at = ?6
         WHERE id = ?9 AND status = 'pending' AND expires_at >= ?6`,
      )
      .bind(
        input.decision,
        choicesJson,
        input.guardianRelation,
        input.signerName,
        input.signerPhone,
        now,
        ipAddress,
        userAgent,
        row.id,
      ),
    db
      .prepare(
        `INSERT INTO consent_events (
           id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at
         ) VALUES (?1, ?2, ?3, 'guardian', ?4, ?5, NULL, ?6, ?7, ?8)`,
      )
      .bind(createId('cev'), row.id, input.decision, row.guardian_id, choicesJson, ipAddress, userAgent, now),
    buildAuditStatement(db, {
      actorUserId: null,
      actorName: input.signerName,
      category: 'form',
      action: `consent.${input.decision}`,
      entityType: 'consent_record',
      entityId: row.id,
      summary: `Guardian ${input.signerName} (${input.guardianRelation}) ${input.decision} ${row.title}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  if (res[0]?.meta.changes !== 1) {
    throw new AppError(409, 'CONFLICT', 'This consent request was already processed or expired.');
  }

  return {
    status: input.decision,
    signedAt: now,
    signerName: input.signerName,
  };
}
