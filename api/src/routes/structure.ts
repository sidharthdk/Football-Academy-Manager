import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import { getCoachSquadScope, requireRole } from '../middleware/rbac.js';
import { parseJsonBody } from '../middleware/validate.js';
import { listUsers } from '../repositories/usersRepo.js';
import {
  createBatchSchema,
  createLocationSchema,
  createSquadSchema,
  updateBatchSchema,
  updateLocationSchema,
  updateSquadSchema,
  type Weekday,
} from '../schemas/structure.js';
import { buildAuditStatement } from '../services/audit.js';

interface DbLocationRow {
  id: string;
  name: string;
  area: string;
  address: string | null;
  is_active: number;
}

interface DbBatchRow {
  id: string;
  name: string;
  location_id: string;
  days_json: string;
  start_time: string;
  end_time: string;
  is_active: number;
}

interface DbSquadRow {
  id: string;
  name: string;
  age_group: string;
  default_batch_id: string;
  is_active: number;
  lead_coach_id: string | null;
}

function mapLocation(r: DbLocationRow) {
  return {
    id: r.id,
    name: r.name,
    area: r.area,
    ...(r.address ? { address: r.address } : {}),
  };
}

function mapBatch(r: DbBatchRow) {
  return {
    id: r.id,
    name: r.name,
    locationId: r.location_id,
    days: JSON.parse(r.days_json) as Weekday[],
    startTime: r.start_time,
    endTime: r.end_time,
  };
}

function mapSquad(r: DbSquadRow) {
  return {
    id: r.id,
    name: r.name,
    ageGroup: r.age_group,
    defaultBatchId: r.default_batch_id,
    coachId: r.lead_coach_id ?? '',
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

/* ---------- Locations ---------- */

export const locationsRoutes = new Hono<AppEnv>();

locationsRoutes.get('/', async (c) => {
  const auth = c.get('auth');
  const includeInactive = auth.role === 'admin' && c.req.query('includeInactive') === 'true';
  const rows = await c.env.DB.prepare(
    `SELECT id, name, area, address, is_active
     FROM locations
     ${includeInactive ? '' : 'WHERE is_active = 1'}
     ORDER BY name ASC`,
  ).all<DbLocationRow>();
  return c.json({ items: (rows.results ?? []).map(mapLocation) });
});

locationsRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createLocationSchema);
  const auth = c.get('auth');
  const now = nowUTC();
  const id = createId('loc');
  const ip = c.req.header('cf-connecting-ip') ?? null;

  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO locations (id, name, area, address, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)`,
      ).bind(id, body.name, body.area, body.address ?? null, now),
      buildAuditStatement(c.env.DB, {
        actorUserId: auth.id,
        actorName: auth.name,
        category: 'settings',
        action: 'location.created',
        entityType: 'location',
        entityId: id,
        summary: `Added training ground ${body.name}`,
        ipAddress: ip,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'A training ground with this name already exists.', {
        name: 'Choose a unique ground name.',
      });
    }
    throw err;
  }

  return c.json({ location: { id, name: body.name, area: body.area, ...(body.address ? { address: body.address } : {}) } }, 201);
});

locationsRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const body = await parseJsonBody(c, updateLocationSchema);
  const existing = await c.env.DB.prepare(
    'SELECT id, name, area, address, is_active FROM locations WHERE id = ?1',
  )
    .bind(id)
    .first<DbLocationRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Training ground not found.');

  const auth = c.get('auth');
  const now = nowUTC();
  const nextName = body.name ?? existing.name;
  const nextArea = body.area ?? existing.area;
  const nextAddress = body.address !== undefined ? body.address : existing.address;
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;

  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE locations SET name = ?1, area = ?2, address = ?3, is_active = ?4, updated_at = ?5 WHERE id = ?6`,
      ).bind(nextName, nextArea, nextAddress, nextActive, now, id),
      buildAuditStatement(c.env.DB, {
        actorUserId: auth.id,
        actorName: auth.name,
        category: 'settings',
        action: 'location.updated',
        entityType: 'location',
        entityId: id,
        summary: `Updated training ground ${nextName}`,
        ipAddress: c.req.header('cf-connecting-ip') ?? null,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'A training ground with this name already exists.', {
        name: 'Choose a unique ground name.',
      });
    }
    throw err;
  }

  return c.json({ location: { id, name: nextName, area: nextArea, ...(nextAddress ? { address: nextAddress } : {}) } });
});

/* ---------- Batches ---------- */

export const batchesRoutes = new Hono<AppEnv>();

batchesRoutes.get('/', async (c) => {
  const auth = c.get('auth');
  const locationId = c.req.query('locationId');
  const includeInactive = auth.role === 'admin' && c.req.query('includeInactive') === 'true';

  const clauses: string[] = [];
  const params: unknown[] = [];
  if (!includeInactive) clauses.push('is_active = 1');
  if (locationId) {
    params.push(locationId);
    clauses.push(`location_id = ?${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await c.env.DB.prepare(
    `SELECT id, name, location_id, days_json, start_time, end_time, is_active
     FROM batches ${where} ORDER BY name ASC`,
  )
    .bind(...params)
    .all<DbBatchRow>();

  return c.json({ items: (rows.results ?? []).map(mapBatch) });
});

batchesRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createBatchSchema);
  const loc = await c.env.DB.prepare('SELECT id FROM locations WHERE id = ?1 AND is_active = 1')
    .bind(body.locationId)
    .first<{ id: string }>();
  if (!loc) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selected training ground does not exist or is inactive.', {
      locationId: 'Choose an active training ground.',
    });
  }

  const auth = c.get('auth');
  const now = nowUTC();
  const id = createId('bt');
  const uniqueDays = [...new Set(body.days)];

  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO batches (id, name, location_id, days_json, start_time, end_time, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7)`,
      ).bind(id, body.name, body.locationId, JSON.stringify(uniqueDays), body.startTime, body.endTime, now),
      buildAuditStatement(c.env.DB, {
        actorUserId: auth.id,
        actorName: auth.name,
        category: 'settings',
        action: 'batch.created',
        entityType: 'batch',
        entityId: id,
        summary: `Added training batch ${body.name}`,
        ipAddress: c.req.header('cf-connecting-ip') ?? null,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'A batch with this name already exists.', { name: 'Choose a unique batch name.' });
    }
    throw err;
  }

  return c.json(
    { batch: { id, name: body.name, locationId: body.locationId, days: uniqueDays, startTime: body.startTime, endTime: body.endTime } },
    201,
  );
});

batchesRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const body = await parseJsonBody(c, updateBatchSchema);
  const existing = await c.env.DB.prepare(
    'SELECT id, name, location_id, days_json, start_time, end_time, is_active FROM batches WHERE id = ?1',
  )
    .bind(id)
    .first<DbBatchRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Training batch not found.');

  const nextLocationId = body.locationId ?? existing.location_id;
  if (body.locationId) {
    const loc = await c.env.DB.prepare('SELECT id FROM locations WHERE id = ?1 AND is_active = 1')
      .bind(body.locationId)
      .first<{ id: string }>();
    if (!loc) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Selected training ground does not exist or is inactive.');
    }
  }

  const nextStart = body.startTime ?? existing.start_time;
  const nextEnd = body.endTime ?? existing.end_time;
  if (nextEnd <= nextStart) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End time must be after start time.', {
      endTime: 'End time must be after start time.',
    });
  }

  const auth = c.get('auth');
  const now = nowUTC();
  const nextName = body.name ?? existing.name;
  const nextDays = body.days ? [...new Set(body.days)] : (JSON.parse(existing.days_json) as Weekday[]);
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;

  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE batches
         SET name = ?1, location_id = ?2, days_json = ?3, start_time = ?4, end_time = ?5, is_active = ?6, updated_at = ?7
         WHERE id = ?8`,
      ).bind(nextName, nextLocationId, JSON.stringify(nextDays), nextStart, nextEnd, nextActive, now, id),
      buildAuditStatement(c.env.DB, {
        actorUserId: auth.id,
        actorName: auth.name,
        category: 'settings',
        action: 'batch.updated',
        entityType: 'batch',
        entityId: id,
        summary: `Updated training batch ${nextName}`,
        ipAddress: c.req.header('cf-connecting-ip') ?? null,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'A batch with this name already exists.', { name: 'Choose a unique batch name.' });
    }
    throw err;
  }

  return c.json({ batch: { id, name: nextName, locationId: nextLocationId, days: nextDays, startTime: nextStart, endTime: nextEnd } });
});

/* ---------- Squads ---------- */

async function querySquads(db: D1Database, scope: Set<string> | null, includeInactive = false) {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (!includeInactive) clauses.push('sq.is_active = 1');
  if (scope !== null) {
    if (scope.size === 0) return [];
    const ids = [...scope];
    const placeholders = ids.map((_, idx) => `?${params.length + idx + 1}`).join(', ');
    params.push(...ids);
    clauses.push(`sq.id IN (${placeholders})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const res = await db
    .prepare(
      `SELECT sq.id, sq.name, sq.age_group, sq.default_batch_id, sq.is_active,
              ca.user_id AS lead_coach_id
       FROM squads sq
       LEFT JOIN coach_assignments ca
         ON ca.squad_id = sq.id AND ca.assignment_role = 'lead' AND ca.effective_to IS NULL
       ${where}
       ORDER BY sq.name ASC`,
    )
    .bind(...params)
    .all<DbSquadRow>();
  return (res.results ?? []).map(mapSquad);
}

async function assertValidLeadCoach(db: D1Database, coachId: string) {
  const coach = await db
    .prepare("SELECT id FROM users WHERE id = ?1 AND role = 'coach' AND is_active = 1")
    .bind(coachId)
    .first<{ id: string }>();
  if (!coach) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selected lead coach must be an active user with coach role.', {
      leadCoachId: 'Choose an active coach.',
    });
  }
}

export const squadsRoutes = new Hono<AppEnv>();

squadsRoutes.get('/', async (c) => {
  const auth = c.get('auth');
  const scope = getCoachSquadScope(c);
  const includeInactive = auth.role === 'admin' && c.req.query('includeInactive') === 'true';
  const items = await querySquads(c.env.DB, scope, includeInactive);
  return c.json({ items });
});

squadsRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await parseJsonBody(c, createSquadSchema);
  const batch = await c.env.DB.prepare('SELECT id FROM batches WHERE id = ?1 AND is_active = 1')
    .bind(body.defaultBatchId)
    .first<{ id: string }>();
  if (!batch) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Default batch does not exist or is inactive.', {
      defaultBatchId: 'Choose an active training batch.',
    });
  }
  if (body.leadCoachId) {
    await assertValidLeadCoach(c.env.DB, body.leadCoachId);
  }

  const auth = c.get('auth');
  const now = nowUTC();
  const today = todayIST();
  const id = createId('sq');

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO squads (id, name, age_group, default_batch_id, is_active, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)`,
    ).bind(id, body.name, body.ageGroup, body.defaultBatchId, now),
  ];
  if (body.leadCoachId) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, effective_to, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'lead', ?4, NULL, ?5, ?5)`,
      ).bind(createId('ca'), body.leadCoachId, id, today, now),
    );
  }
  statements.push(
    buildAuditStatement(c.env.DB, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'settings',
      action: 'squad.created',
      entityType: 'squad',
      entityId: id,
      summary: `Created squad ${body.name} (${body.ageGroup})`,
      ipAddress: c.req.header('cf-connecting-ip') ?? null,
      createdAt: now,
    }),
  );

  try {
    await c.env.DB.batch(statements);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'A squad with this name already exists.', { name: 'Choose a unique squad name.' });
    }
    throw err;
  }

  return c.json(
    {
      squad: {
        id,
        name: body.name,
        ageGroup: body.ageGroup,
        defaultBatchId: body.defaultBatchId,
        coachId: body.leadCoachId ?? '',
      },
    },
    201,
  );
});

squadsRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const body = await parseJsonBody(c, updateSquadSchema);
  const existing = await c.env.DB.prepare(
    `SELECT sq.id, sq.name, sq.age_group, sq.default_batch_id, sq.is_active,
            ca.user_id AS lead_coach_id
     FROM squads sq
     LEFT JOIN coach_assignments ca
       ON ca.squad_id = sq.id AND ca.assignment_role = 'lead' AND ca.effective_to IS NULL
     WHERE sq.id = ?1`,
  )
    .bind(id)
    .first<DbSquadRow>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Squad not found.');

  const nextBatchId = body.defaultBatchId ?? existing.default_batch_id;
  if (body.defaultBatchId) {
    const batch = await c.env.DB.prepare('SELECT id FROM batches WHERE id = ?1 AND is_active = 1')
      .bind(body.defaultBatchId)
      .first<{ id: string }>();
    if (!batch) throw new AppError(400, 'VALIDATION_ERROR', 'Default batch does not exist or is inactive.');
  }
  if (body.leadCoachId) {
    await assertValidLeadCoach(c.env.DB, body.leadCoachId);
  }

  const auth = c.get('auth');
  const now = nowUTC();
  const today = todayIST();
  const nextName = body.name ?? existing.name;
  const nextAge = body.ageGroup ?? existing.age_group;
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE squads SET name = ?1, age_group = ?2, default_batch_id = ?3, is_active = ?4, updated_at = ?5 WHERE id = ?6`,
    ).bind(nextName, nextAge, nextBatchId, nextActive, now, id),
  ];

  if (body.leadCoachId !== undefined && body.leadCoachId !== existing.lead_coach_id) {
    statements.push(
      c.env.DB.prepare(
        `UPDATE coach_assignments
         SET effective_to = ?1, updated_at = ?2
         WHERE squad_id = ?3 AND assignment_role = 'lead' AND effective_to IS NULL`,
      ).bind(today, now, id),
    );
    if (body.leadCoachId !== null) {
      // Close any existing assistant assignment for this coach on this squad before promoting to lead
      statements.push(
        c.env.DB.prepare(
          `UPDATE coach_assignments
           SET effective_to = ?1, updated_at = ?2
           WHERE squad_id = ?3 AND user_id = ?4 AND effective_to IS NULL`,
        ).bind(today, now, id, body.leadCoachId),
        c.env.DB.prepare(
          `INSERT INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, effective_to, created_at, updated_at)
           VALUES (?1, ?2, ?3, 'lead', ?4, NULL, ?5, ?5)`,
        ).bind(createId('ca'), body.leadCoachId, id, today, now),
      );
    }
  }

  statements.push(
    buildAuditStatement(c.env.DB, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'settings',
      action: 'squad.updated',
      entityType: 'squad',
      entityId: id,
      summary: `Updated squad ${nextName}`,
      ipAddress: c.req.header('cf-connecting-ip') ?? null,
      createdAt: now,
    }),
  );

  try {
    await c.env.DB.batch(statements);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, 'CONFLICT', 'A squad with this name already exists.', { name: 'Choose a unique squad name.' });
    }
    throw err;
  }

  const nextLead = body.leadCoachId !== undefined ? (body.leadCoachId ?? '') : (existing.lead_coach_id ?? '');
  return c.json({ squad: { id, name: nextName, ageGroup: nextAge, defaultBatchId: nextBatchId, coachId: nextLead } });
});

/* ---------- Reference Bundle (matches frontend ReferenceData) ---------- */

export const referenceRoutes = new Hono<AppEnv>();

referenceRoutes.get('/', async (c) => {
  const scope = getCoachSquadScope(c);
  const [locRes, batchRes, squadItems, staffList] = await Promise.all([
    c.env.DB.prepare('SELECT id, name, area, address, is_active FROM locations WHERE is_active = 1 ORDER BY name ASC').all<DbLocationRow>(),
    c.env.DB.prepare('SELECT id, name, location_id, days_json, start_time, end_time, is_active FROM batches WHERE is_active = 1 ORDER BY name ASC').all<DbBatchRow>(),
    querySquads(c.env.DB, scope, false),
    listUsers(c.env.DB, { active: 'true' }),
  ]);

  return c.json({
    locations: (locRes.results ?? []).map(mapLocation),
    batches: (batchRes.results ?? []).map(mapBatch),
    squads: squadItems,
    staff: staffList.map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      phone: u.phone,
      email: u.email,
      squadIds: u.squadIds,
    })),
  });
});
