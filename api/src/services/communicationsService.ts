import type { AuthUser } from '../env.js';
import { nowUTC } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import type {
  CreateMessageTemplateInput,
  ListMessageLogsQuery,
  SendCommunicationInput,
} from '../schemas/communications.js';
import { buildAuditStatement } from './audit.js';

export interface MessageTemplateItem {
  id: string;
  code: string;
  title: string;
  channel: 'whatsapp' | 'sms' | 'email';
  bodyTemplate: string;
  allowedRoles: 'admin' | 'both';
}

export interface MessageLogItem {
  id: string;
  templateId?: string;
  studentId?: string;
  playerName?: string;
  guardianName?: string;
  squadId?: string;
  squadName?: string;
  channel: 'whatsapp' | 'sms' | 'email';
  recipient: string;
  renderedBody: string;
  deliveryStatus: 'queued' | 'sent' | 'failed' | 'manual-link';
  sentByName: string;
  sentAt: string;
}

export interface MessageLaunchLink {
  recipientName: string;
  recipient: string;
  playerName: string;
  url: string;
}

function assertCoachSquadScope(auth: AuthUser, squadId: string): void {
  if (auth.role === 'coach' && !auth.squadIds.includes(squadId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only send notices to your assigned squads.');
  }
}

function buildLaunchUrl(channel: 'whatsapp' | 'sms' | 'email', recipient: string, body: string): string {
  const encoded = encodeURIComponent(body);
  if (channel === 'whatsapp') {
    const digits = recipient.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    return `https://wa.me/91${digits}?text=${encoded}`;
  }
  if (channel === 'sms') {
    const digits = recipient.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    return `sms:+91${digits}?body=${encoded}`;
  }
  return `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent('Football Academy Update')}&body=${encoded}`;
}

export async function listMessageTemplates(db: D1Database, auth: AuthUser): Promise<MessageTemplateItem[]> {
  const where = auth.role === 'coach' ? "WHERE is_active = 1 AND allowed_roles = 'both'" : 'WHERE is_active = 1';
  const res = await db
    .prepare(
      `SELECT id, code, title, channel, body_template, allowed_roles
       FROM message_templates
       ${where}
       ORDER BY title ASC`,
    )
    .all<{
      id: string;
      code: string;
      title: string;
      channel: MessageTemplateItem['channel'];
      body_template: string;
      allowed_roles: 'admin' | 'both';
    }>();

  return (res.results ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    channel: r.channel,
    bodyTemplate: r.body_template,
    allowedRoles: r.allowed_roles,
  }));
}

export async function createMessageTemplate(
  db: D1Database,
  actor: AuthUser,
  input: CreateMessageTemplateInput,
  ipAddress: string | null,
): Promise<MessageTemplateItem> {
  const id = createId('mtpl');
  const now = nowUTC();

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO message_templates (
             id, code, title, channel, body_template, allowed_roles, is_active, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7)`,
        )
        .bind(id, input.code, input.title, input.channel, input.bodyTemplate, input.allowedRoles, now),
      buildAuditStatement(db, {
        actorUserId: actor.id,
        actorName: actor.name,
        category: 'settings',
        action: 'message_template.created',
        entityType: 'message_template',
        entityId: id,
        summary: `Added message template "${input.title}"`,
        ipAddress,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      throw new AppError(409, 'CONFLICT', 'A template with this code already exists.', {
        code: 'Choose a unique template code.',
      });
    }
    throw err;
  }

  return {
    id,
    code: input.code,
    title: input.title,
    channel: input.channel,
    bodyTemplate: input.bodyTemplate,
    allowedRoles: input.allowedRoles,
  };
}

export async function listMessageLogs(db: D1Database, auth: AuthUser, query: ListMessageLogsQuery) {
  if (query.squadId) {
    assertCoachSquadScope(auth, query.squadId);
  }

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (auth.role === 'coach') {
    if (auth.squadIds.length === 0) {
      params.push(auth.id);
      clauses.push(`ml.sent_by_user_id = ?${params.length}`);
    } else {
      const sqPlaceholders = auth.squadIds.map((_, i) => `?${params.length + i + 1}`).join(', ');
      params.push(...auth.squadIds);
      params.push(auth.id);
      clauses.push(`(ml.squad_id IN (${sqPlaceholders}) OR ml.sent_by_user_id = ?${params.length})`);
    }
  }

  if (query.squadId) {
    params.push(query.squadId);
    clauses.push(`ml.squad_id = ?${params.length}`);
  }
  if (query.channel) {
    params.push(query.channel);
    clauses.push(`ml.channel = ?${params.length}`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS cnt FROM message_logs ml ${where}`).bind(...params).first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT
           ml.id, ml.template_id, ml.student_id,
           (st.first_name || ' ' || st.last_name) AS player_name,
           g.name AS guardian_name,
           ml.squad_id, sq.name AS squad_name,
           ml.channel, ml.recipient, ml.rendered_body, ml.delivery_status,
           u.name AS sent_by_name, ml.sent_at
         FROM message_logs ml
         JOIN users u ON u.id = ml.sent_by_user_id
         LEFT JOIN students st ON st.id = ml.student_id
         LEFT JOIN guardians g ON g.id = ml.guardian_id
         LEFT JOIN squads sq ON sq.id = ml.squad_id
         ${where}
         ORDER BY ml.sent_at DESC, ml.id DESC
         LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
      )
      .bind(...params, query.limit, offset)
      .all<{
        id: string;
        template_id: string | null;
        student_id: string | null;
        player_name: string | null;
        guardian_name: string | null;
        squad_id: string | null;
        squad_name: string | null;
        channel: MessageLogItem['channel'];
        recipient: string;
        rendered_body: string;
        delivery_status: MessageLogItem['deliveryStatus'];
        sent_by_name: string;
        sent_at: string;
      }>(),
  ]);

  return {
    items: (rows.results ?? []).map((r) => ({
      id: r.id,
      ...(r.template_id ? { templateId: r.template_id } : {}),
      ...(r.student_id ? { studentId: r.student_id } : {}),
      ...(r.player_name ? { playerName: r.player_name } : {}),
      ...(r.guardian_name ? { guardianName: r.guardian_name } : {}),
      ...(r.squad_id ? { squadId: r.squad_id } : {}),
      ...(r.squad_name ? { squadName: r.squad_name } : {}),
      channel: r.channel,
      recipient: r.recipient,
      renderedBody: r.rendered_body,
      deliveryStatus: r.delivery_status,
      sentByName: r.sent_by_name,
      sentAt: r.sent_at,
    })),
    total: countRow?.cnt ?? 0,
    page: query.page,
    pageSize: query.limit,
  };
}

interface RecipientRow {
  student_id: string;
  player_name: string;
  squad_id: string;
  squad_name: string;
  guardian_id: string;
  guardian_name: string;
  phone: string;
  email: string | null;
}

export async function sendCommunication(
  db: D1Database,
  auth: AuthUser,
  input: SendCommunicationInput,
  ipAddress: string | null,
): Promise<{ sentCount: number; launchLinks: MessageLaunchLink[]; summary: string }> {
  if (input.templateId) {
    const tpl = await db
      .prepare('SELECT id, allowed_roles FROM message_templates WHERE id = ?1 AND is_active = 1')
      .bind(input.templateId)
      .first<{ id: string; allowed_roles: 'admin' | 'both' }>();
    if (!tpl) throw new AppError(400, 'VALIDATION_ERROR', 'Selected template is invalid or inactive.');
    if (auth.role === 'coach' && tpl.allowed_roles !== 'both') {
      throw new AppError(403, 'FORBIDDEN', 'Coaches cannot use administrator-only message templates.');
    }
  }

  let recipients: RecipientRow[] = [];
  if (input.studentId) {
    const row = await db
      .prepare(
        `SELECT
           st.id AS student_id, (st.first_name || ' ' || st.last_name) AS player_name,
           se.squad_id, sq.name AS squad_name,
           g.id AS guardian_id, g.name AS guardian_name, g.phone, g.email
         FROM students st
         JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
         JOIN squads sq ON sq.id = se.squad_id
         JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
         JOIN guardians g ON g.id = sg.guardian_id
         WHERE st.id = ?1 AND st.archived_at IS NULL`,
      )
      .bind(input.studentId)
      .first<RecipientRow>();
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Player or primary guardian contact not found.');
    assertCoachSquadScope(auth, row.squad_id);
    recipients = [row];
  } else if (input.squadId) {
    assertCoachSquadScope(auth, input.squadId);
    const sq = await db.prepare('SELECT id, name FROM squads WHERE id = ?1 AND is_active = 1').bind(input.squadId).first<{ id: string; name: string }>();
    if (!sq) throw new AppError(404, 'NOT_FOUND', 'Squad not found.');

    const res = await db
      .prepare(
        `SELECT
           st.id AS student_id, (st.first_name || ' ' || st.last_name) AS player_name,
           se.squad_id, sq.name AS squad_name,
           g.id AS guardian_id, g.name AS guardian_name, g.phone, g.email
         FROM students st
         JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
         JOIN squads sq ON sq.id = se.squad_id
         JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
         JOIN guardians g ON g.id = sg.guardian_id
         WHERE se.squad_id = ?1 AND st.archived_at IS NULL AND st.status IN ('active', 'trial')
         ORDER BY LOWER(st.first_name) ASC, LOWER(st.last_name) ASC`,
      )
      .bind(input.squadId)
      .all<RecipientRow>();
    recipients = res.results ?? [];
  }

  const now = nowUTC();
  const launchLinks: MessageLaunchLink[] = [];
  const statements: D1PreparedStatement[] = [];

  for (const r of recipients) {
    const contact = input.channel === 'email' ? r.email : r.phone;
    if (!contact) continue;
    statements.push(
      db
        .prepare(
          `INSERT INTO message_logs (
             id, template_id, student_id, guardian_id, squad_id,
             channel, recipient, rendered_body, delivery_status, sent_by_user_id, sent_at, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'manual-link', ?9, ?10, ?10, ?10)`,
        )
        .bind(
          createId('msg'),
          input.templateId ?? null,
          r.student_id,
          r.guardian_id,
          r.squad_id,
          input.channel,
          contact,
          input.body,
          auth.id,
          now,
        ),
    );
    launchLinks.push({
      recipientName: r.guardian_name,
      recipient: contact,
      playerName: r.player_name,
      url: buildLaunchUrl(input.channel, contact, input.body),
    });
  }

  if (launchLinks.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      input.channel === 'email'
        ? 'No linked guardian email addresses found for the selected recipient(s).'
        : 'No active guardian phone numbers found for the selected recipient(s).',
    );
  }

  const targetSummary = input.studentId
    ? `notice to ${recipients[0]?.player_name}'s guardian`
    : `${recipients[0]?.squad_name ?? input.squadId} (${launchLinks.length} guardians)`;

  statements.push(
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'session',
      action: 'communication.logged',
      entityType: input.studentId ? 'student' : 'squad',
      entityId: input.studentId ?? input.squadId!,
      summary: `Logged ${input.channel} notice for ${targetSummary}`,
      metadata: { channel: input.channel, recipientCount: launchLinks.length },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  return {
    sentCount: launchLinks.length,
    launchLinks,
    summary: `Prepared ${launchLinks.length} ${input.channel} link${launchLinks.length === 1 ? '' : 's'} for ${targetSummary}.`,
  };
}
