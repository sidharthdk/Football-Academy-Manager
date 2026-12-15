import type { AuthUser } from '../env.js';
import { addDays, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { paiseToRupees } from '../lib/money.js';
import { mapStudentRow, STUDENT_SELECT_SQL, type DbStudentRow } from '../repositories/studentsRepo.js';
import { findUserById } from '../repositories/usersRepo.js';
import { hydrateSessionSummaries } from './sessionsService.js';

function isAttendanceComplete(s: { status: string; markedCount: number; rosterCount: number }): boolean {
  return s.status === 'completed' || (s.status !== 'cancelled' && s.rosterCount > 0 && s.markedCount >= s.rosterCount);
}

function mapAuditCategoryToActivityKind(
  category: string,
): 'attendance' | 'player' | 'enquiry' | 'fee' | 'form' | 'session' {
  if (
    category === 'attendance' ||
    category === 'player' ||
    category === 'enquiry' ||
    category === 'fee' ||
    category === 'form' ||
    category === 'session'
  ) {
    return category;
  }
  return 'session';
}

export async function getAdminDashboard(db: D1Database, date: string = todayIST()) {
  const dueSoonUpper = addDays(date, 7);

  const [
    sessionsRes,
    playerCountsRes,
    enquiriesRes,
    trialsRes,
    feesRes,
    formsRes,
    tournamentsRes,
    tournamentSquadsRes,
    activityRes,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT ts.id, ts.session_date, ts.squad_id, sq.name AS squad_name,
                ts.batch_id, bt.name AS batch_name, ts.location_id, loc.name AS location_name,
                ts.coach_id, u.name AS coach_name, ts.start_time, ts.end_time, ts.status,
                ts.cancellation_reason, ts.attendance_saved_at
         FROM training_sessions ts
         JOIN squads sq ON sq.id = ts.squad_id
         JOIN batches bt ON bt.id = ts.batch_id
         JOIN locations loc ON loc.id = ts.location_id
         JOIN users u ON u.id = ts.coach_id
         WHERE ts.session_date = ?1
         ORDER BY ts.start_time ASC, sq.name ASC`,
      )
      .bind(date)
      .all<{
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
      }>(),
    db
      .prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM students
         WHERE archived_at IS NULL AND status IN ('active', 'trial')
         GROUP BY status`,
      )
      .all<{ status: string; cnt: number }>(),
    db
      .prepare(
        `SELECT id, child_name, guardian_name, phone, age_group, source, received_at, follow_up_due, status
         FROM enquiries
         WHERE status IN ('new', 'contacted') OR SUBSTR(received_at, 1, 10) = ?1
         ORDER BY follow_up_due ASC`,
      )
      .bind(date)
      .all<{
        id: string;
        child_name: string;
        guardian_name: string;
        phone: string;
        age_group: string;
        source: string;
        received_at: string;
        follow_up_due: string;
        status: string;
      }>(),
    db
      .prepare(
        `SELECT tb.id, tb.enquiry_id, enq.child_name, enq.phone AS guardian_phone, enq.age_group,
                tb.trial_date, tb.trial_time, tb.location_id, loc.name AS location_name, tb.status
         FROM trial_bookings tb
         JOIN enquiries enq ON enq.id = tb.enquiry_id
         JOIN locations loc ON loc.id = tb.location_id
         WHERE tb.trial_date = ?1 OR tb.status = 'missed' OR (tb.status = 'unconfirmed' AND tb.trial_date >= ?1)
         ORDER BY tb.trial_date ASC, tb.trial_time ASC`,
      )
      .bind(date)
      .all<{
        id: string;
        enquiry_id: string;
        child_name: string;
        guardian_phone: string;
        age_group: string;
        trial_date: string;
        trial_time: string;
        location_id: string;
        location_name: string;
        status: string;
      }>(),
    db
      .prepare(
        `SELECT fc.id, fc.student_id, st.first_name || ' ' || st.last_name AS player_name,
                sq.name AS squad_name, COALESCE(g.name, '—') AS guardian_name, COALESCE(g.phone, '') AS guardian_phone,
                fc.period_label, (fc.amount_paise - fc.discount_paise - fc.paid_paise) AS balance_paise,
                fc.due_date,
                (SELECT MAX(SUBSTR(ff.reminded_at, 1, 10)) FROM fee_followups ff WHERE ff.fee_charge_id = fc.id) AS last_reminder_at
         FROM fee_charges fc
         JOIN students st ON st.id = fc.student_id AND st.archived_at IS NULL
         JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
         JOIN squads sq ON sq.id = se.squad_id
         LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
         LEFT JOIN guardians g ON g.id = sg.guardian_id
         WHERE fc.status IN ('unpaid', 'partial') AND fc.due_date <= ?1
         ORDER BY fc.due_date ASC`,
      )
      .bind(dueSoonUpper)
      .all<{
        id: string;
        student_id: string;
        player_name: string;
        squad_name: string;
        guardian_name: string;
        guardian_phone: string;
        period_label: string;
        balance_paise: number;
        due_date: string;
        last_reminder_at: string | null;
      }>(),
    db
      .prepare(
        `SELECT cr.id, cr.student_id, st.first_name || ' ' || st.last_name AS player_name,
                COALESCE(g.name, '—') AS guardian_name, sq.name AS squad_name,
                cr.form_type, cr.sent_on
         FROM consent_records cr
         JOIN students st ON st.id = cr.student_id AND st.archived_at IS NULL
         JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
         JOIN squads sq ON sq.id = se.squad_id
         LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
         LEFT JOIN guardians g ON g.id = sg.guardian_id
         WHERE cr.status = 'pending'
         ORDER BY cr.sent_on ASC`,
      )
      .all<{
        id: string;
        student_id: string;
        player_name: string;
        guardian_name: string;
        squad_name: string;
        form_type: string;
        sent_on: string;
      }>(),
    db
      .prepare(
        `SELECT id, name, start_date, end_date, venue, entry_status
         FROM tournaments
         WHERE end_date >= ?1 AND archived_at IS NULL
         ORDER BY start_date ASC`,
      )
      .bind(date)
      .all<{
        id: string;
        name: string;
        start_date: string;
        end_date: string;
        venue: string;
        entry_status: 'confirmed' | 'pending-confirmation' | 'registration-open';
      }>(),
    db
      .prepare(
        `SELECT ts.tournament_id, ts.squad_id, sq.name AS squad_name
         FROM tournament_squads ts
         JOIN squads sq ON sq.id = ts.squad_id`,
      )
      .all<{ tournament_id: string; squad_id: string; squad_name: string }>(),
    db
      .prepare(
        `SELECT id, created_at, actor_name, category, summary
         FROM audit_logs
         ORDER BY created_at DESC, id DESC
         LIMIT 10`,
      )
      .all<{ id: string; created_at: string; actor_name: string; category: string; summary: string }>(),
  ]);

  const sessions = await hydrateSessionSummaries(db, sessionsRes.results ?? []);
  const running = sessions.filter((s) => s.status !== 'cancelled');

  const countMap = new Map((playerCountsRes.results ?? []).map((r) => [r.status, r.cnt]));

  const allEnquiries = (enquiriesRes.results ?? []).map((e) => ({
    id: e.id,
    childName: e.child_name,
    guardianName: e.guardian_name,
    phone: e.phone,
    ageGroup: e.age_group,
    source: e.source,
    receivedAt: e.received_at,
    followUpDue: e.follow_up_due,
    status: e.status,
  }));
  const openEnquiries = allEnquiries.filter((e) => e.status === 'new' || e.status === 'contacted');

  const allTrials = (trialsRes.results ?? []).map((t) => ({
    id: t.id,
    enquiryId: t.enquiry_id,
    childName: t.child_name,
    guardianPhone: t.guardian_phone,
    ageGroup: t.age_group,
    date: t.trial_date,
    time: t.trial_time,
    locationId: t.location_id,
    locationName: t.location_name,
    status: t.status,
  }));

  const feeEntries = (feesRes.results ?? []).map((f) => ({
    amountPaise: f.balance_paise,
    item: {
      id: f.id,
      playerId: f.student_id,
      period: f.period_label,
      amount: paiseToRupees(f.balance_paise),
      dueDate: f.due_date,
      ...(f.last_reminder_at ? { lastReminderAt: f.last_reminder_at } : {}),
      playerName: f.player_name,
      squadName: f.squad_name,
      guardianName: f.guardian_name,
      guardianPhone: f.guardian_phone,
    },
  }));
  const overdueEntries = feeEntries.filter((e) => e.item.dueDate < date);
  const dueSoonEntries = feeEntries.filter((e) => e.item.dueDate >= date);
  const overduePaise = overdueEntries.reduce((sum, e) => sum + e.amountPaise, 0);

  const squadsByTournament = new Map<string, { ids: string[]; names: string[] }>();
  for (const ts of tournamentSquadsRes.results ?? []) {
    const entry = squadsByTournament.get(ts.tournament_id) ?? { ids: [], names: [] };
    entry.ids.push(ts.squad_id);
    entry.names.push(ts.squad_name);
    squadsByTournament.set(ts.tournament_id, entry);
  }

  return {
    date,
    sessions,
    totals: {
      activePlayers: countMap.get('active') ?? 0,
      trialPlayers: countMap.get('trial') ?? 0,
      sessionsToday: sessions.length,
      sessionsCancelled: sessions.length - running.length,
      sessionsAttendanceComplete: running.filter(isAttendanceComplete).length,
      playersExpected: running.reduce((n, s) => n + s.rosterCount, 0),
      playersPresent: running.reduce((n, s) => n + s.attendedCount, 0),
      playersMarked: running.reduce((n, s) => n + s.markedCount, 0),
    },
    enquiries: {
      open: openEnquiries.length,
      newToday: allEnquiries.filter((e) => e.receivedAt.slice(0, 10) === date),
      overdue: openEnquiries.filter((e) => e.followUpDue < date),
    },
    trialsToday: allTrials.filter((t) => t.date === date),
    trialsNeedingAction: allTrials.filter(
      (t) => t.status === 'missed' || (t.status === 'unconfirmed' && t.date >= date),
    ),
    feeFollowUps: {
      overdue: overdueEntries.map((e) => e.item),
      dueSoon: dueSoonEntries.map((e) => e.item),
      overdueAmount: paiseToRupees(overduePaise),
    },
    unsignedForms: (formsRes.results ?? []).map((f) => ({
      id: f.id,
      playerId: f.student_id,
      type: f.form_type,
      sentOn: f.sent_on,
      signed: false,
      playerName: f.player_name,
      guardianName: f.guardian_name,
      squadName: f.squad_name,
    })),
    tournaments: (tournamentsRes.results ?? []).map((t) => {
      const sq = squadsByTournament.get(t.id) ?? { ids: [], names: [] };
      return {
        id: t.id,
        name: t.name,
        startDate: t.start_date,
        endDate: t.end_date,
        venue: t.venue,
        squadIds: sq.ids,
        squadNames: sq.names,
        entryStatus: t.entry_status,
      };
    }),
    activity: (activityRes.results ?? []).map((a) => ({
      id: a.id,
      at: a.created_at,
      actor: a.actor_name,
      kind: mapAuditCategoryToActivityKind(a.category),
      message: a.summary,
    })),
  };
}

export async function getCoachDashboard(
  db: D1Database,
  auth: AuthUser,
  requestedCoachId?: string,
  date: string = todayIST(),
) {
  // Coaches cannot view another coach's dashboard even if ?coachId= is passed
  const targetCoachId = auth.role === 'admin' && requestedCoachId ? requestedCoachId : auth.id;
  const coach = await findUserById(db, targetCoachId);
  if (!coach) {
    throw new AppError(404, 'NOT_FOUND', 'Coach profile not found.');
  }

  const squadIds = coach.squadIds;
  if (squadIds.length === 0) {
    return {
      date,
      coach: {
        id: coach.id,
        name: coach.name,
        role: coach.role,
        phone: coach.phone,
        email: coach.email,
        squadIds: [],
      },
      sessionsToday: [],
      squads: [],
      playersToFollowUp: [],
      tournaments: [],
    };
  }

  const sqPlaceholders = squadIds.map((_, i) => `?${i + 1}`).join(', ');
  const since = addDays(date, -14);

  const [sessionsTodayRes, squadMetaRes, rosterRes, recentAttRes, nextSessionsRes, tournamentsRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT ts.id, ts.session_date, ts.squad_id, sq.name AS squad_name,
                  ts.batch_id, bt.name AS batch_name, ts.location_id, loc.name AS location_name,
                  ts.coach_id, u.name AS coach_name, ts.start_time, ts.end_time, ts.status,
                  ts.cancellation_reason, ts.attendance_saved_at
           FROM training_sessions ts
           JOIN squads sq ON sq.id = ts.squad_id
           JOIN batches bt ON bt.id = ts.batch_id
           JOIN locations loc ON loc.id = ts.location_id
           JOIN users u ON u.id = ts.coach_id
           WHERE ts.session_date = ?1 AND (ts.squad_id IN (${squadIds.map((_, i) => `?${i + 2}`).join(', ')}) OR ts.coach_id = ?${squadIds.length + 2})
           ORDER BY ts.start_time ASC`,
        )
        .bind(date, ...squadIds, coach.id)
        .all<{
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
        }>(),
      db
        .prepare(`SELECT id, name, age_group FROM squads WHERE id IN (${sqPlaceholders}) ORDER BY name ASC`)
        .bind(...squadIds)
        .all<{ id: string; name: string; age_group: string }>(),
      db
        .prepare(
          `${STUDENT_SELECT_SQL}
           WHERE se.squad_id IN (${sqPlaceholders}) AND st.archived_at IS NULL AND st.status IN ('active', 'trial')`,
        )
        .bind(...squadIds)
        .all<DbStudentRow>(),
      db
        .prepare(
          `SELECT ts.id AS session_id, ts.squad_id, ts.session_date, sa.student_id, sa.status
           FROM training_sessions ts
           JOIN student_attendance sa ON sa.session_id = ts.id
           WHERE ts.squad_id IN (${sqPlaceholders})
             AND ts.status = 'completed'
             AND ts.session_date >= ?${squadIds.length + 1}
             AND ts.session_date < ?${squadIds.length + 2}
           ORDER BY ts.session_date DESC, ts.start_time DESC`,
        )
        .bind(...squadIds, since, date)
        .all<{ session_id: string; squad_id: string; session_date: string; student_id: string; status: string }>(),
      db
        .prepare(
          `SELECT ts.id, ts.session_date, ts.squad_id, sq.name AS squad_name,
                  ts.batch_id, bt.name AS batch_name, ts.location_id, loc.name AS location_name,
                  ts.coach_id, u.name AS coach_name, ts.start_time, ts.end_time, ts.status,
                  ts.cancellation_reason, ts.attendance_saved_at
           FROM training_sessions ts
           JOIN squads sq ON sq.id = ts.squad_id
           JOIN batches bt ON bt.id = ts.batch_id
           JOIN locations loc ON loc.id = ts.location_id
           JOIN users u ON u.id = ts.coach_id
           WHERE ts.squad_id IN (${sqPlaceholders})
             AND ts.session_date >= ?${squadIds.length + 1}
             AND ts.status = 'scheduled'
           ORDER BY ts.session_date ASC, ts.start_time ASC`,
        )
        .bind(...squadIds, date)
        .all<{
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
        }>(),
      db
        .prepare(
          `SELECT DISTINCT t.id, t.name, t.start_date, t.end_date, t.venue, t.entry_status
           FROM tournaments t
           JOIN tournament_squads ts ON ts.tournament_id = t.id
           WHERE t.end_date >= ?1 AND t.archived_at IS NULL
             AND ts.squad_id IN (${squadIds.map((_, i) => `?${i + 2}`).join(', ')})
           ORDER BY t.start_date ASC`,
        )
        .bind(date, ...squadIds)
        .all<{
          id: string;
          name: string;
          start_date: string;
          end_date: string;
          venue: string;
          entry_status: 'confirmed' | 'pending-confirmation' | 'registration-open';
        }>(),
    ]);

  const [sessionsToday, nextSessions] = await Promise.all([
    hydrateSessionSummaries(db, sessionsTodayRes.results ?? []),
    hydrateSessionSummaries(db, nextSessionsRes.results ?? []),
  ]);

  const rosterPlayers = (rosterRes.results ?? []).map(mapStudentRow);
  const recentMarks = recentAttRes.results ?? [];

  const squads = (squadMetaRes.results ?? []).map((sq) => {
    const sqPlayers = rosterPlayers.filter((p) => p.squadId === sq.id);
    const sqMarks = recentMarks.filter((m) => m.squad_id === sq.id);
    const attended = sqMarks.filter((m) => m.status === 'present' || m.status === 'late').length;
    const recentAttendanceRate = sqMarks.length === 0 ? null : attended / sqMarks.length;
    const nextSession = nextSessions.find((s) => s.squadId === sq.id) ?? null;
    return {
      id: sq.id,
      name: sq.name,
      ageGroup: sq.age_group,
      playerCount: sqPlayers.length,
      recentAttendanceRate,
      nextSession,
    };
  });

  // Players who missed sessions in their squad's last 3 completed sessions
  const playersToFollowUp: Array<{ player: ReturnType<typeof mapStudentRow>; missed: number; of: number }> = [];
  for (const sqId of squadIds) {
    const sqMarks = recentMarks.filter((m) => m.squad_id === sqId);
    const lastThreeIds: string[] = [];
    for (const m of sqMarks) {
      if (!lastThreeIds.includes(m.session_id)) lastThreeIds.push(m.session_id);
      if (lastThreeIds.length === 3) break;
    }
    if (lastThreeIds.length === 0) continue;
    const lastThreeSet = new Set(lastThreeIds);
    for (const player of rosterPlayers.filter((p) => p.squadId === sqId)) {
      const missed = sqMarks.filter(
        (m) => lastThreeSet.has(m.session_id) && m.student_id === player.id && m.status === 'absent',
      ).length;
      if (missed >= 1) {
        playersToFollowUp.push({ player, missed, of: lastThreeIds.length });
      }
    }
  }
  playersToFollowUp.sort((a, b) => b.missed - a.missed);

  const tournamentItems = await Promise.all(
    (tournamentsRes.results ?? []).map(async (t) => {
      const sqRes = await db
        .prepare(
          `SELECT ts.squad_id, sq.name AS squad_name
           FROM tournament_squads ts
           JOIN squads sq ON sq.id = ts.squad_id
           WHERE ts.tournament_id = ?1`,
        )
        .bind(t.id)
        .all<{ squad_id: string; squad_name: string }>();
      return {
        id: t.id,
        name: t.name,
        startDate: t.start_date,
        endDate: t.end_date,
        venue: t.venue,
        squadIds: (sqRes.results ?? []).map((r) => r.squad_id),
        squadNames: (sqRes.results ?? []).map((r) => r.squad_name),
        entryStatus: t.entry_status,
      };
    }),
  );

  return {
    date,
    coach: {
      id: coach.id,
      name: coach.name,
      role: coach.role,
      phone: coach.phone,
      email: coach.email,
      squadIds: coach.squadIds,
    },
    sessionsToday,
    squads,
    playersToFollowUp: playersToFollowUp.slice(0, 8),
    tournaments: tournamentItems,
  };
}
