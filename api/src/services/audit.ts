import { createId } from '../lib/ids.js';

export type AuditCategory =
  | 'attendance'
  | 'player'
  | 'enquiry'
  | 'fee'
  | 'form'
  | 'session'
  | 'tournament'
  | 'auth'
  | 'settings';

export interface AuditLogInput {
  actorUserId: string | null;
  actorName: string;
  category: AuditCategory;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorName: string;
  category: AuditCategory;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export function buildAuditStatement(db: D1Database, input: AuditLogInput): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_logs (
         id, actor_user_id, actor_name, category, action,
         entity_type, entity_id, summary, metadata_json, ip_address, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
    )
    .bind(
      createId('aud'),
      input.actorUserId,
      input.actorName,
      input.category,
      input.action,
      input.entityType,
      input.entityId,
      input.summary,
      input.metadata ? JSON.stringify(input.metadata) : null,
      input.ipAddress ?? null,
      input.createdAt,
    );
}

export interface AuditLogFilters {
  category?: AuditCategory;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  limit?: number;
  offset?: number;
}

interface DbAuditRow {
  id: string;
  actor_user_id: string | null;
  actor_name: string;
  category: AuditCategory;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  metadata_json: string | null;
  ip_address: string | null;
  created_at: string;
}

export async function listAuditLogs(
  db: D1Database,
  filters: AuditLogFilters = {},
): Promise<{ items: AuditLogRecord[]; total: number }> {
  const limit = Math.min(50, Math.max(1, filters.limit ?? 25));
  const offset = Math.max(0, filters.offset ?? 0);

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.category) {
    params.push(filters.category);
    clauses.push(`category = ?${params.length}`);
  }
  if (filters.entityType) {
    params.push(filters.entityType);
    clauses.push(`entity_type = ?${params.length}`);
  }
  if (filters.entityId) {
    params.push(filters.entityId);
    clauses.push(`entity_id = ?${params.length}`);
  }
  if (filters.actorUserId) {
    params.push(filters.actorUserId);
    clauses.push(`actor_user_id = ?${params.length}`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${where}`)
    .bind(...params)
    .first<{ cnt: number }>();

  const listParams = [...params, limit, offset];
  const rows = await db
    .prepare(
      `SELECT id, actor_user_id, actor_name, category, action, entity_type, entity_id,
              summary, metadata_json, ip_address, created_at
       FROM audit_logs
       ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
    )
    .bind(...listParams)
    .all<DbAuditRow>();

  const items: AuditLogRecord[] = (rows.results ?? []).map((row) => ({
    id: row.id,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    category: row.category,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    summary: row.summary,
    metadata: row.metadata_json ? (JSON.parse(row.metadata_json) as Record<string, unknown>) : null,
    ipAddress: row.ip_address,
    createdAt: row.created_at,
  }));

  return { items, total: countRow?.cnt ?? 0 };
}
