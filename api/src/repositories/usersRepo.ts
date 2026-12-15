import type { Role, UserStatus } from '../env.js';

export interface StaffMemberRecord {
  id: string;
  clerkUserId: string | null;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  isActive: boolean;
  squadIds: string[];
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface DbStaffRow {
  id: string;
  clerk_user_id: string | null;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  is_active: number;
  deactivated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActiveAssignmentRow {
  id: string;
  squad_id: string;
  assignment_role: 'lead' | 'assistant';
}

function mapStaffRow(row: DbStaffRow, squadIds: string[]): StaffMemberRecord {
  return {
    id: row.id,
    clerkUserId: row.clerk_user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    isActive: row.is_active === 1,
    squadIds,
    deactivatedAt: row.deactivated_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findUserById(db: D1Database, id: string): Promise<StaffMemberRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, clerk_user_id, name, email, phone, role, status, is_active,
              deactivated_at, created_at, updated_at
       FROM users
       WHERE id = ?1`,
    )
    .bind(id)
    .first<DbStaffRow>();
  if (!row) return null;

  const assignments = await findActiveCoachAssignments(db, row.id);
  return mapStaffRow(
    row,
    assignments.map((a) => a.squad_id),
  );
}

export async function findUserByEmail(db: D1Database, email: string): Promise<DbStaffRow | null> {
  return db
    .prepare(
      `SELECT id, clerk_user_id, name, email, phone, role, status, is_active,
              deactivated_at, created_at, updated_at
       FROM users
       WHERE LOWER(email) = LOWER(?1)`,
    )
    .bind(email)
    .first<DbStaffRow>();
}

export async function findActiveUserByPhone(
  db: D1Database,
  phone: string,
  excludeUserId?: string,
): Promise<{ id: string } | null> {
  if (excludeUserId) {
    return db
      .prepare('SELECT id FROM users WHERE phone = ?1 AND is_active = 1 AND id != ?2')
      .bind(phone, excludeUserId)
      .first<{ id: string }>();
  }
  return db
    .prepare('SELECT id FROM users WHERE phone = ?1 AND is_active = 1')
    .bind(phone)
    .first<{ id: string }>();
}

export async function listUsers(
  db: D1Database,
  filters: { role?: Role; status?: UserStatus; active?: 'true' | 'false'; q?: string },
): Promise<StaffMemberRecord[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.role) {
    params.push(filters.role);
    clauses.push(`role = ?${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    clauses.push(`status = ?${params.length}`);
  }
  if (filters.active !== undefined) {
    params.push(filters.active === 'true' ? 1 : 0);
    clauses.push(`is_active = ?${params.length}`);
  }
  if (filters.q) {
    const pattern = `%${filters.q.toLowerCase()}%`;
    params.push(pattern);
    const p = params.length;
    clauses.push(`(LOWER(name) LIKE ?${p} OR LOWER(email) LIKE ?${p} OR phone LIKE ?${p})`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const usersRes = await db
    .prepare(
      `SELECT id, clerk_user_id, name, email, phone, role, status, is_active,
              deactivated_at, created_at, updated_at
       FROM users
       ${where}
       ORDER BY is_active DESC, LOWER(name) ASC`,
    )
    .bind(...params)
    .all<DbStaffRow>();

  const assignmentsRes = await db
    .prepare(
      `SELECT user_id, squad_id
       FROM coach_assignments
       WHERE effective_to IS NULL
       ORDER BY squad_id ASC`,
    )
    .all<{ user_id: string; squad_id: string }>();

  const squadsByUser = new Map<string, string[]>();
  for (const row of assignmentsRes.results ?? []) {
    const list = squadsByUser.get(row.user_id) ?? [];
    list.push(row.squad_id);
    squadsByUser.set(row.user_id, list);
  }

  return (usersRes.results ?? []).map((u) => mapStaffRow(u, squadsByUser.get(u.id) ?? []));
}

export async function findActiveSquadIds(db: D1Database, squadIds: string[]): Promise<Set<string>> {
  if (squadIds.length === 0) return new Set();
  const placeholders = squadIds.map((_, idx) => `?${idx + 1}`).join(', ');
  const res = await db
    .prepare(`SELECT id FROM squads WHERE is_active = 1 AND id IN (${placeholders})`)
    .bind(...squadIds)
    .all<{ id: string }>();
  return new Set((res.results ?? []).map((r) => r.id));
}

export async function countActiveAdmins(db: D1Database): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1`)
    .first<{ cnt: number }>();
  return row?.cnt ?? 0;
}

export async function findActiveCoachAssignments(
  db: D1Database,
  userId: string,
): Promise<ActiveAssignmentRow[]> {
  const res = await db
    .prepare(
      `SELECT id, squad_id, assignment_role
       FROM coach_assignments
       WHERE user_id = ?1 AND effective_to IS NULL
       ORDER BY squad_id ASC`,
    )
    .bind(userId)
    .all<ActiveAssignmentRow>();
  return res.results ?? [];
}

export async function hasOtherActiveLeadCoach(
  db: D1Database,
  squadId: string,
  excludeUserId: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT id
       FROM coach_assignments
       WHERE squad_id = ?1 AND assignment_role = 'lead' AND effective_to IS NULL AND user_id != ?2
       LIMIT 1`,
    )
    .bind(squadId, excludeUserId)
    .first<{ id: string }>();
  return row !== null;
}
