import type { AuthUser } from '../env.js';
import { nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import type {
  CreateFeeChargeInput,
  CreateFollowupInput,
  ListFeeChargesQuery,
  RecordPaymentInput,
} from '../schemas/fees.js';
import { buildAuditStatement } from './audit.js';

export interface FeeCategoryItem {
  id: string;
  name: string;
  billingCycle: 'monthly' | 'quarterly' | 'one-time';
  defaultAmountPaise: number;
}

export interface FeeChargeItem {
  id: string;
  studentId: string;
  academyCode: string;
  playerName: string;
  squadId: string;
  squadName: string;
  guardianName: string;
  guardianPhone: string;
  categoryId: string;
  categoryName: string;
  periodLabel: string;
  amountPaise: number;
  discountPaise: number;
  paidPaise: number;
  balancePaise: number;
  dueDate: string;
  status: 'unpaid' | 'partial' | 'paid' | 'waived';
  notes?: string;
  lastReminderAt?: string;
}

export interface PaymentItem {
  id: string;
  idempotencyKey?: string;
  feeChargeId: string;
  studentId: string;
  amountPaise: number;
  paymentDate: string;
  paymentMethod: 'upi' | 'cash' | 'card' | 'bank_transfer';
  referenceCode?: string;
  notes?: string;
  recordedByName: string;
  voidedAt?: string;
  voidReason?: string;
  createdAt: string;
}

export interface FeeFollowupItem {
  id: string;
  feeChargeId: string;
  channel: 'phone' | 'whatsapp' | 'email' | 'in-person';
  outcome: string;
  remindedAt: string;
  nextFollowupDate?: string;
  loggedByName: string;
}

interface DbFeeChargeRow {
  id: string;
  student_id: string;
  academy_code: string;
  player_name: string;
  squad_id: string;
  squad_name: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  category_id: string;
  category_name: string;
  period_label: string;
  amount_paise: number;
  discount_paise: number;
  paid_paise: number;
  due_date: string;
  status: FeeChargeItem['status'];
  notes: string | null;
  last_reminder_at: string | null;
}

interface DbPaymentRow {
  id: string;
  idempotency_key: string | null;
  fee_charge_id: string;
  student_id: string;
  amount_paise: number;
  payment_date: string;
  payment_method: PaymentItem['paymentMethod'];
  reference_code: string | null;
  notes: string | null;
  recorded_by_name: string;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
}

function mapCharge(r: DbFeeChargeRow): FeeChargeItem {
  const balancePaise = Math.max(0, r.amount_paise - r.discount_paise - r.paid_paise);
  return {
    id: r.id,
    studentId: r.student_id,
    academyCode: r.academy_code,
    playerName: r.player_name,
    squadId: r.squad_id,
    squadName: r.squad_name,
    guardianName: r.guardian_name ?? 'Unassigned',
    guardianPhone: r.guardian_phone ?? '',
    categoryId: r.category_id,
    categoryName: r.category_name,
    periodLabel: r.period_label,
    amountPaise: r.amount_paise,
    discountPaise: r.discount_paise,
    paidPaise: r.paid_paise,
    balancePaise,
    dueDate: r.due_date,
    status: r.status,
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.last_reminder_at ? { lastReminderAt: r.last_reminder_at } : {}),
  };
}

function mapPayment(r: DbPaymentRow): PaymentItem {
  return {
    id: r.id,
    ...(r.idempotency_key ? { idempotencyKey: r.idempotency_key } : {}),
    feeChargeId: r.fee_charge_id,
    studentId: r.student_id,
    amountPaise: r.amount_paise,
    paymentDate: r.payment_date,
    paymentMethod: r.payment_method,
    ...(r.reference_code ? { referenceCode: r.reference_code } : {}),
    ...(r.notes ? { notes: r.notes } : {}),
    recordedByName: r.recorded_by_name,
    ...(r.voided_at ? { voidedAt: r.voided_at } : {}),
    ...(r.void_reason ? { voidReason: r.void_reason } : {}),
    createdAt: r.created_at,
  };
}

const CHARGE_SELECT_SQL = `
  SELECT
    fc.id, fc.student_id, st.academy_code,
    (st.first_name || ' ' || st.last_name) AS player_name,
    se.squad_id, sq.name AS squad_name,
    g.name AS guardian_name, g.phone AS guardian_phone,
    fc.category_id, fcat.name AS category_name,
    fc.period_label, fc.amount_paise, fc.discount_paise, fc.paid_paise,
    fc.due_date, fc.status, fc.notes,
    (SELECT MAX(ff.reminded_at) FROM fee_followups ff WHERE ff.fee_charge_id = fc.id) AS last_reminder_at
  FROM fee_charges fc
  JOIN students st ON st.id = fc.student_id
  JOIN fee_categories fcat ON fcat.id = fc.category_id
  JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
  JOIN squads sq ON sq.id = se.squad_id
  LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
  LEFT JOIN guardians g ON g.id = sg.guardian_id
`;

export async function listFeeCategories(db: D1Database): Promise<FeeCategoryItem[]> {
  const res = await db
    .prepare(
      `SELECT id, name, billing_cycle, default_amount_paise
       FROM fee_categories
       WHERE is_active = 1
       ORDER BY default_amount_paise ASC`,
    )
    .all<{
      id: string;
      name: string;
      billing_cycle: FeeCategoryItem['billingCycle'];
      default_amount_paise: number;
    }>();

  return (res.results ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    billingCycle: r.billing_cycle,
    defaultAmountPaise: r.default_amount_paise,
  }));
}

export async function listFeeCharges(db: D1Database, query: ListFeeChargesQuery) {
  const today = todayIST();
  const monthPrefix = today.slice(0, 7);
  const clauses: string[] = ['st.archived_at IS NULL'];
  const params: unknown[] = [];

  if (query.status) {
    params.push(query.status);
    clauses.push(`fc.status = ?${params.length}`);
  }
  if (query.overdue === 'true') {
    params.push(today);
    clauses.push(`fc.status IN ('unpaid', 'partial') AND fc.due_date < ?${params.length}`);
  }
  if (query.studentId) {
    params.push(query.studentId);
    clauses.push(`fc.student_id = ?${params.length}`);
  }
  if (query.squadId) {
    params.push(query.squadId);
    clauses.push(`se.squad_id = ?${params.length}`);
  }
  if (query.q) {
    const pattern = `%${query.q.toLowerCase()}%`;
    params.push(pattern);
    const p = params.length;
    clauses.push(
      `(LOWER(st.first_name || ' ' || st.last_name) LIKE ?${p} OR LOWER(st.academy_code) LIKE ?${p} OR LOWER(fc.period_label) LIKE ?${p} OR LOWER(COALESCE(g.name, '')) LIKE ?${p})`,
    );
  }

  const where = `WHERE ${clauses.join(' AND ')}`;
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows, summaryRow, monthPaidRow] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM fee_charges fc
         JOIN students st ON st.id = fc.student_id
         JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
         LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
         LEFT JOIN guardians g ON g.id = sg.guardian_id
         ${where}`,
      )
      .bind(...params)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `${CHARGE_SELECT_SQL}
         ${where}
         ORDER BY
           CASE WHEN fc.status IN ('unpaid', 'partial') THEN 0 ELSE 1 END ASC,
           fc.due_date ASC,
           fc.created_at DESC
         LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
      )
      .bind(...params, query.limit, offset)
      .all<DbFeeChargeRow>(),
    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN fc.status IN ('unpaid', 'partial') THEN fc.amount_paise - fc.discount_paise - fc.paid_paise ELSE 0 END), 0) AS outstanding_paise,
           COALESCE(SUM(CASE WHEN fc.status IN ('unpaid', 'partial') AND fc.due_date < ?1 THEN fc.amount_paise - fc.discount_paise - fc.paid_paise ELSE 0 END), 0) AS overdue_paise
         FROM fee_charges fc
         JOIN students st ON st.id = fc.student_id
         WHERE st.archived_at IS NULL`,
      )
      .bind(today)
      .first<{ outstanding_paise: number; overdue_paise: number }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS collected_month_paise
         FROM payments
         WHERE voided_at IS NULL AND substr(payment_date, 1, 7) = ?1`,
      )
      .bind(monthPrefix)
      .first<{ collected_month_paise: number }>(),
  ]);

  return {
    items: (rows.results ?? []).map(mapCharge),
    total: countRow?.cnt ?? 0,
    page: query.page,
    pageSize: query.limit,
    summary: {
      outstandingPaise: summaryRow?.outstanding_paise ?? 0,
      overduePaise: summaryRow?.overdue_paise ?? 0,
      collectedMonthPaise: monthPaidRow?.collected_month_paise ?? 0,
    },
  };
}

export async function createFeeCharge(
  db: D1Database,
  actor: AuthUser,
  input: CreateFeeChargeInput,
  ipAddress: string | null,
): Promise<FeeChargeItem> {
  const [student, category] = await Promise.all([
    db.prepare('SELECT id, first_name, last_name FROM students WHERE id = ?1 AND archived_at IS NULL').bind(input.studentId).first<{ id: string; first_name: string; last_name: string }>(),
    db.prepare('SELECT id, name FROM fee_categories WHERE id = ?1 AND is_active = 1').bind(input.categoryId).first<{ id: string; name: string }>(),
  ]);
  if (!student) throw new AppError(404, 'NOT_FOUND', 'Player not found.');
  if (!category) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active fee category.', { categoryId: 'Invalid category.' });

  const id = createId('fee');
  const now = nowUTC();

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO fee_charges (
             id, student_id, category_id, period_label, amount_paise, discount_paise, paid_paise,
             due_date, status, notes, created_by_user_id, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, 'unpaid', ?8, ?9, ?10, ?10)`,
        )
        .bind(
          id,
          input.studentId,
          input.categoryId,
          input.periodLabel,
          input.amountPaise,
          input.discountPaise,
          input.dueDate,
          input.notes ?? null,
          actor.id,
          now,
        ),
      buildAuditStatement(db, {
        actorUserId: actor.id,
        actorName: actor.name,
        category: 'fee',
        action: 'fee_charge.created',
        entityType: 'fee_charge',
        entityId: id,
        summary: `Added ${category.name} (${input.periodLabel}) for ${student.first_name} ${student.last_name}`,
        metadata: { amountPaise: input.amountPaise, discountPaise: input.discountPaise },
        ipAddress,
        createdAt: now,
      }),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      throw new AppError(
        409,
        'CONFLICT',
        'A fee charge for this player, category, and period already exists.',
        { periodLabel: 'Choose a distinct fee period.' },
      );
    }
    throw err;
  }

  const created = await db.prepare(`${CHARGE_SELECT_SQL} WHERE fc.id = ?1`).bind(id).first<DbFeeChargeRow>();
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created fee charge could not be loaded.');
  return mapCharge(created);
}

export async function getFeeChargeDetail(db: D1Database, chargeId: string) {
  const chargeRow = await db.prepare(`${CHARGE_SELECT_SQL} WHERE fc.id = ?1`).bind(chargeId).first<DbFeeChargeRow>();
  if (!chargeRow) throw new AppError(404, 'NOT_FOUND', 'Fee charge not found.');

  const [paymentsRes, followupsRes] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.idempotency_key, p.fee_charge_id, p.student_id, p.amount_paise,
                p.payment_date, p.payment_method, p.reference_code, p.notes,
                u.name AS recorded_by_name, p.voided_at, p.void_reason, p.created_at
         FROM payments p
         JOIN users u ON u.id = p.recorded_by_user_id
         WHERE p.fee_charge_id = ?1
         ORDER BY p.payment_date DESC, p.created_at DESC`,
      )
      .bind(chargeId)
      .all<DbPaymentRow>(),
    db
      .prepare(
        `SELECT ff.id, ff.fee_charge_id, ff.channel, ff.outcome, ff.reminded_at,
                ff.next_followup_date, u.name AS logged_by_name
         FROM fee_followups ff
         JOIN users u ON u.id = ff.logged_by_user_id
         WHERE ff.fee_charge_id = ?1
         ORDER BY ff.reminded_at DESC`,
      )
      .bind(chargeId)
      .all<{
        id: string;
        fee_charge_id: string;
        channel: CreateFollowupInput['channel'];
        outcome: string;
        reminded_at: string;
        next_followup_date: string | null;
        logged_by_name: string;
      }>(),
  ]);

  return {
    charge: mapCharge(chargeRow),
    payments: (paymentsRes.results ?? []).map(mapPayment),
    followups: (followupsRes.results ?? []).map((f) => ({
      id: f.id,
      feeChargeId: f.fee_charge_id,
      channel: f.channel,
      outcome: f.outcome,
      remindedAt: f.reminded_at,
      ...(f.next_followup_date ? { nextFollowupDate: f.next_followup_date } : {}),
      loggedByName: f.logged_by_name,
    })),
  };
}

export async function recordFeePayment(
  db: D1Database,
  actor: AuthUser,
  chargeId: string,
  input: RecordPaymentInput,
  ipAddress: string | null,
): Promise<{ payment: PaymentItem; charge: FeeChargeItem; idempotentReplay: boolean }> {
  if (input.idempotencyKey) {
    const existing = await db
      .prepare(
        `SELECT p.id, p.idempotency_key, p.fee_charge_id, p.student_id, p.amount_paise,
                p.payment_date, p.payment_method, p.reference_code, p.notes,
                u.name AS recorded_by_name, p.voided_at, p.void_reason, p.created_at
         FROM payments p
         JOIN users u ON u.id = p.recorded_by_user_id
         WHERE p.idempotency_key = ?1`,
      )
      .bind(input.idempotencyKey)
      .first<DbPaymentRow>();
    if (existing) {
      if (existing.fee_charge_id !== chargeId || existing.amount_paise !== input.amountPaise) {
        throw new AppError(409, 'CONFLICT', 'Idempotency key does not match the original payment parameters.');
      }
      const chargeRow = await db.prepare(`${CHARGE_SELECT_SQL} WHERE fc.id = ?1`).bind(chargeId).first<DbFeeChargeRow>();
      if (!chargeRow) throw new AppError(404, 'NOT_FOUND', 'Fee charge not found.');
      return { payment: mapPayment(existing), charge: mapCharge(chargeRow), idempotentReplay: true };
    }
  }

  const paymentId = createId('pay');
  const now = nowUTC();

  // Atomic conditional write prevents concurrent payments from exceeding remaining balance
  const batchResults = await db.batch([
    db
      .prepare(
        `INSERT INTO payments (
           id, idempotency_key, fee_charge_id, student_id, amount_paise,
           payment_date, payment_method, reference_code, notes,
           recorded_by_user_id, voided_at, void_reason, voided_by_user_id, created_at, updated_at
         )
         SELECT
           ?1, ?2, fc.id, fc.student_id, ?3,
           ?4, ?5, ?6, ?7,
           ?8, NULL, NULL, NULL, ?9, ?9
         FROM fee_charges fc
         WHERE fc.id = ?10
           AND fc.status IN ('unpaid', 'partial')
           AND (
             fc.amount_paise - fc.discount_paise - COALESCE(
               (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fc.id AND p.voided_at IS NULL),
               0
             )
           ) >= ?3`,
      )
      .bind(
        paymentId,
        input.idempotencyKey ?? null,
        input.amountPaise,
        input.paymentDate,
        input.paymentMethod,
        input.referenceCode ?? null,
        input.notes ?? null,
        actor.id,
        now,
        chargeId,
      ),
    db
      .prepare(
        `UPDATE fee_charges
         SET
           paid_paise = COALESCE(
             (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
             0
           ),
           status = CASE
             WHEN status = 'waived' THEN 'waived'
             WHEN COALESCE(
               (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
               0
             ) = 0 THEN 'unpaid'
             WHEN COALESCE(
               (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
               0
             ) >= (amount_paise - discount_paise) THEN 'paid'
             ELSE 'partial'
           END,
           updated_at = ?1
         WHERE id = ?2`,
      )
      .bind(now, chargeId),
  ]);

  if (batchResults[0]?.meta.changes !== 1) {
    const exists = await db.prepare('SELECT id, status FROM fee_charges WHERE id = ?1').bind(chargeId).first<{ id: string; status: string }>();
    if (!exists) throw new AppError(404, 'NOT_FOUND', 'Fee charge not found.');
    throw new AppError(
      409,
      'CONFLICT',
      'Payment exceeds remaining balance or fee charge is already paid or waived.',
      { amountPaise: 'Payment cannot exceed remaining balance.' },
    );
  }

  const [paymentRow, chargeRow] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.idempotency_key, p.fee_charge_id, p.student_id, p.amount_paise,
                p.payment_date, p.payment_method, p.reference_code, p.notes,
                u.name AS recorded_by_name, p.voided_at, p.void_reason, p.created_at
         FROM payments p
         JOIN users u ON u.id = p.recorded_by_user_id
         WHERE p.id = ?1`,
      )
      .bind(paymentId)
      .first<DbPaymentRow>(),
    db.prepare(`${CHARGE_SELECT_SQL} WHERE fc.id = ?1`).bind(chargeId).first<DbFeeChargeRow>(),
  ]);

  if (!paymentRow || !chargeRow) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Recorded payment could not be loaded.');
  }

  await buildAuditStatement(db, {
    actorUserId: actor.id,
    actorName: actor.name,
    category: 'fee',
    action: 'payment.recorded',
    entityType: 'payment',
    entityId: paymentId,
    summary: `Recorded ${input.paymentMethod.toUpperCase()} payment for ${chargeRow.player_name} (${chargeRow.period_label})`,
    metadata: { chargeId, amountPaise: input.amountPaise, paymentMethod: input.paymentMethod },
    ipAddress,
    createdAt: now,
  }).run();

  return { payment: mapPayment(paymentRow), charge: mapCharge(chargeRow), idempotentReplay: false };
}

export async function voidFeePayment(
  db: D1Database,
  actor: AuthUser,
  paymentId: string,
  reason: string,
  ipAddress: string | null,
): Promise<{ payment: PaymentItem; charge: FeeChargeItem }> {
  const existing = await db
    .prepare('SELECT id, fee_charge_id, amount_paise, voided_at FROM payments WHERE id = ?1')
    .bind(paymentId)
    .first<{ id: string; fee_charge_id: string; amount_paise: number; voided_at: string | null }>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Payment not found.');
  if (existing.voided_at) throw new AppError(409, 'CONFLICT', 'This payment has already been voided.');

  const now = nowUTC();
  const res = await db.batch([
    db
      .prepare(
        `UPDATE payments
         SET voided_at = ?1, void_reason = ?2, voided_by_user_id = ?3, updated_at = ?1
         WHERE id = ?4 AND voided_at IS NULL`,
      )
      .bind(now, reason, actor.id, paymentId),
    db
      .prepare(
        `UPDATE fee_charges
         SET
           paid_paise = COALESCE(
             (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
             0
           ),
           status = CASE
             WHEN status = 'waived' THEN 'waived'
             WHEN COALESCE(
               (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
               0
             ) = 0 THEN 'unpaid'
             WHEN COALESCE(
               (SELECT SUM(p.amount_paise) FROM payments p WHERE p.fee_charge_id = fee_charges.id AND p.voided_at IS NULL),
               0
             ) >= (amount_paise - discount_paise) THEN 'paid'
             ELSE 'partial'
           END,
           updated_at = ?1
         WHERE id = ?2`,
      )
      .bind(now, existing.fee_charge_id),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'fee',
      action: 'payment.voided',
      entityType: 'payment',
      entityId: paymentId,
      summary: `Voided payment on charge ${existing.fee_charge_id}: ${reason}`,
      metadata: { chargeId: existing.fee_charge_id, amountPaise: existing.amount_paise, reason },
      ipAddress,
      createdAt: now,
    }),
  ]);

  if (res[0]?.meta.changes !== 1) {
    throw new AppError(409, 'CONFLICT', 'This payment has already been voided.');
  }

  const [paymentRow, chargeRow] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.idempotency_key, p.fee_charge_id, p.student_id, p.amount_paise,
                p.payment_date, p.payment_method, p.reference_code, p.notes,
                u.name AS recorded_by_name, p.voided_at, p.void_reason, p.created_at
         FROM payments p
         JOIN users u ON u.id = p.recorded_by_user_id
         WHERE p.id = ?1`,
      )
      .bind(paymentId)
      .first<DbPaymentRow>(),
    db.prepare(`${CHARGE_SELECT_SQL} WHERE fc.id = ?1`).bind(existing.fee_charge_id).first<DbFeeChargeRow>(),
  ]);

  if (!paymentRow || !chargeRow) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Voided payment could not be loaded.');
  }

  return { payment: mapPayment(paymentRow), charge: mapCharge(chargeRow) };
}

export async function logFeeFollowup(
  db: D1Database,
  actor: AuthUser,
  chargeId: string,
  input: CreateFollowupInput,
  ipAddress: string | null,
) {
  const charge = await db.prepare('SELECT id, period_label FROM fee_charges WHERE id = ?1').bind(chargeId).first<{ id: string; period_label: string }>();
  if (!charge) throw new AppError(404, 'NOT_FOUND', 'Fee charge not found.');

  const id = createId('ffu');
  const now = nowUTC();

  await db.batch([
    db
      .prepare(
        `INSERT INTO fee_followups (
           id, fee_charge_id, channel, outcome, reminded_at, next_followup_date, logged_by_user_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?5, ?5)`,
      )
      .bind(id, chargeId, input.channel, input.outcome, now, input.nextFollowupDate ?? null, actor.id),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'fee',
      action: 'fee_followup.logged',
      entityType: 'fee_charge',
      entityId: chargeId,
      summary: `Logged ${input.channel} fee follow-up (${charge.period_label})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  return {
    id,
    feeChargeId: chargeId,
    channel: input.channel,
    outcome: input.outcome,
    remindedAt: now,
    ...(input.nextFollowupDate ? { nextFollowupDate: input.nextFollowupDate } : {}),
    loggedByName: actor.name,
  };
}

export async function waiveFeeCharge(
  db: D1Database,
  actor: AuthUser,
  chargeId: string,
  reason: string,
  ipAddress: string | null,
): Promise<FeeChargeItem> {
  const existing = await db.prepare('SELECT id, paid_paise, status, period_label FROM fee_charges WHERE id = ?1').bind(chargeId).first<{
    id: string;
    paid_paise: number;
    status: string;
    period_label: string;
  }>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Fee charge not found.');
  if (existing.paid_paise > 0) {
    throw new AppError(409, 'CONFLICT', 'Void existing payments before waiving this fee charge.');
  }
  if (existing.status === 'waived') {
    throw new AppError(409, 'CONFLICT', 'This fee charge is already waived.');
  }

  const now = nowUTC();
  await db.batch([
    db
      .prepare(`UPDATE fee_charges SET status = 'waived', notes = ?1, updated_at = ?2 WHERE id = ?3 AND paid_paise = 0`)
      .bind(`Waived: ${reason}`, now, chargeId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'fee',
      action: 'fee_charge.waived',
      entityType: 'fee_charge',
      entityId: chargeId,
      summary: `Waived fee charge (${existing.period_label}): ${reason}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const updated = await db.prepare(`${CHARGE_SELECT_SQL} WHERE fc.id = ?1`).bind(chargeId).first<DbFeeChargeRow>();
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Waived fee charge could not be loaded.');
  return mapCharge(updated);
}
