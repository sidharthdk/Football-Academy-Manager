import type { AuthUser } from '../env.js';
import { nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import type {
  CreateTournamentInput,
  CreateTournamentMatchInput,
  UpdateTournamentInput,
  UpdateTournamentMatchInput,
  UpsertTournamentParticipantsInput,
} from '../schemas/tournaments.js';
import { buildAuditStatement } from './audit.js';

export interface TournamentSummaryItem {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  venue: string;
  venueAddress?: string;
  venueMapUrl?: string;
  defaultReportingTime?: string;
  kitRequirements?: string;
  organizerName?: string;
  organizerPhone?: string;
  coordinatorUserId?: string;
  coordinatorName?: string;
  emergencyContactPhone?: string;
  entryStatus: 'confirmed' | 'pending-confirmation' | 'registration-open';
  notes?: string;
  squadIds: string[];
  squadNames: string[];
}

export interface TournamentMatchItem {
  id: string;
  tournamentId: string;
  squadId: string;
  squadName: string;
  matchDate: string;
  reportingTime: string;
  kickoffTime: string;
  opponentName: string;
  pitchName?: string;
  matchFormat?: string;
  status: 'scheduled' | 'completed' | 'postponed' | 'cancelled';
  resultSummary?: string;
  notes?: string;
}

export interface TournamentParticipantItem {
  studentId: string;
  academyCode: string;
  playerName: string;
  squadId: string;
  squadName: string;
  availability: 'invited' | 'confirmed' | 'declined';
  kitConfirmed: boolean;
  travelConsentId?: string;
  travelConsentStatus?: 'pending' | 'granted' | 'declined' | 'withdrawn' | 'expired';
}

interface DbTournamentRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  venue: string;
  venue_address: string | null;
  venue_map_url: string | null;
  default_reporting_time: string | null;
  kit_requirements: string | null;
  organizer_name: string | null;
  organizer_phone: string | null;
  coordinator_user_id: string | null;
  coordinator_name: string | null;
  emergency_contact_phone: string | null;
  entry_status: TournamentSummaryItem['entryStatus'];
  notes: string | null;
}

function mapTournamentRow(
  r: DbTournamentRow,
  squadIds: string[],
  squadNames: string[],
): TournamentSummaryItem {
  return {
    id: r.id,
    name: r.name,
    startDate: r.start_date,
    endDate: r.end_date,
    venue: r.venue,
    ...(r.venue_address ? { venueAddress: r.venue_address } : {}),
    ...(r.venue_map_url ? { venueMapUrl: r.venue_map_url } : {}),
    ...(r.default_reporting_time ? { defaultReportingTime: r.default_reporting_time } : {}),
    ...(r.kit_requirements ? { kitRequirements: r.kit_requirements } : {}),
    ...(r.organizer_name ? { organizerName: r.organizer_name } : {}),
    ...(r.organizer_phone ? { organizerPhone: r.organizer_phone } : {}),
    ...(r.coordinator_user_id ? { coordinatorUserId: r.coordinator_user_id } : {}),
    ...(r.coordinator_name ? { coordinatorName: r.coordinator_name } : {}),
    ...(r.emergency_contact_phone ? { emergencyContactPhone: r.emergency_contact_phone } : {}),
    entryStatus: r.entry_status,
    ...(r.notes ? { notes: r.notes } : {}),
    squadIds,
    squadNames,
  };
}

export async function listTournaments(db: D1Database, auth: AuthUser, includePast = false): Promise<TournamentSummaryItem[]> {
  const today = todayIST();
  const dateFilter = includePast ? '' : 'AND tr.end_date >= ?1';
  const rows = await db
    .prepare(
      `SELECT
         tr.id, tr.name, tr.start_date, tr.end_date, tr.venue,
         tr.venue_address, tr.venue_map_url, tr.default_reporting_time,
         tr.kit_requirements, tr.organizer_name, tr.organizer_phone,
         tr.coordinator_user_id, u.name AS coordinator_name,
         tr.emergency_contact_phone, tr.entry_status, tr.notes
       FROM tournaments tr
       LEFT JOIN users u ON u.id = tr.coordinator_user_id
       WHERE tr.archived_at IS NULL ${dateFilter}
       ORDER BY tr.start_date ASC`,
    )
    .bind(...(includePast ? [] : [today]))
    .all<DbTournamentRow>();

  const tournaments = rows.results ?? [];
  if (tournaments.length === 0) return [];

  const ids = tournaments.map((t) => t.id);
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(', ');
  const sqRes = await db
    .prepare(
      `SELECT ts.tournament_id, ts.squad_id, sq.name AS squad_name
       FROM tournament_squads ts
       JOIN squads sq ON sq.id = ts.squad_id
       WHERE ts.tournament_id IN (${placeholders})
       ORDER BY sq.name ASC`,
    )
    .bind(...ids)
    .all<{ tournament_id: string; squad_id: string; squad_name: string }>();

  const squadMap = new Map<string, { ids: string[]; names: string[] }>();
  for (const s of sqRes.results ?? []) {
    const entry = squadMap.get(s.tournament_id) ?? { ids: [], names: [] };
    entry.ids.push(s.squad_id);
    entry.names.push(s.squad_name);
    squadMap.set(s.tournament_id, entry);
  }

  return tournaments
    .map((t) => {
      const sq = squadMap.get(t.id) ?? { ids: [], names: [] };
      return mapTournamentRow(t, sq.ids, sq.names);
    })
    .filter((t) => auth.role === 'admin' || t.squadIds.some((id) => auth.squadIds.includes(id)));
}

export async function getTournamentDetail(db: D1Database, auth: AuthUser, tournamentId: string) {
  const row = await db
    .prepare(
      `SELECT
         tr.id, tr.name, tr.start_date, tr.end_date, tr.venue,
         tr.venue_address, tr.venue_map_url, tr.default_reporting_time,
         tr.kit_requirements, tr.organizer_name, tr.organizer_phone,
         tr.coordinator_user_id, u.name AS coordinator_name,
         tr.emergency_contact_phone, tr.entry_status, tr.notes
       FROM tournaments tr
       LEFT JOIN users u ON u.id = tr.coordinator_user_id
       WHERE tr.id = ?1 AND tr.archived_at IS NULL`,
    )
    .bind(tournamentId)
    .first<DbTournamentRow>();

  if (!row) throw new AppError(404, 'NOT_FOUND', 'Tournament not found.');

  const squadsRes = await db
    .prepare(
      `SELECT ts.squad_id, sq.name AS squad_name, ts.matchday_coach_id, u.name AS coach_name,
              ts.reporting_time, ts.kit_override
       FROM tournament_squads ts
       JOIN squads sq ON sq.id = ts.squad_id
       LEFT JOIN users u ON u.id = ts.matchday_coach_id
       WHERE ts.tournament_id = ?1
       ORDER BY sq.name ASC`,
    )
    .bind(tournamentId)
    .all<{
      squad_id: string;
      squad_name: string;
      matchday_coach_id: string | null;
      coach_name: string | null;
      reporting_time: string | null;
      kit_override: string | null;
    }>();

  const allSquads = squadsRes.results ?? [];
  const allSquadIds = allSquads.map((s) => s.squad_id);

  if (auth.role === 'coach' && !allSquadIds.some((id) => auth.squadIds.includes(id))) {
    throw new AppError(403, 'FORBIDDEN', 'This tournament does not include any of your assigned squads.');
  }

  const visibleSquads =
    auth.role === 'coach' ? allSquads.filter((s) => auth.squadIds.includes(s.squad_id)) : allSquads;
  const visibleSquadIds = visibleSquads.map((s) => s.squad_id);

  if (visibleSquadIds.length === 0) {
    return {
      tournament: mapTournamentRow(row, allSquadIds, allSquads.map((s) => s.squad_name)),
      squads: [],
      matches: [],
      participants: [],
    };
  }

  const sqPlaceholders = visibleSquadIds.map((_, i) => `?${i + 2}`).join(', ');
  const rosterPlaceholders = visibleSquadIds.map((_, i) => `?${i + 1}`).join(', ');

  const [matchesRes, rosterRes, participantsRes, consentsRes] = await Promise.all([
    db
      .prepare(
        `SELECT tm.id, tm.tournament_id, tm.squad_id, sq.name AS squad_name,
                tm.match_date, tm.reporting_time, tm.kickoff_time, tm.opponent_name,
                tm.pitch_name, tm.match_format, tm.status, tm.result_summary, tm.notes
         FROM tournament_matches tm
         JOIN squads sq ON sq.id = tm.squad_id
         WHERE tm.tournament_id = ?1 AND tm.squad_id IN (${sqPlaceholders})
         ORDER BY tm.match_date ASC, tm.kickoff_time ASC`,
      )
      .bind(tournamentId, ...visibleSquadIds)
      .all<{
        id: string;
        tournament_id: string;
        squad_id: string;
        squad_name: string;
        match_date: string;
        reporting_time: string;
        kickoff_time: string;
        opponent_name: string;
        pitch_name: string | null;
        match_format: string | null;
        status: TournamentMatchItem['status'];
        result_summary: string | null;
        notes: string | null;
      }>(),
    db
      .prepare(
        `SELECT st.id AS student_id, st.academy_code, (st.first_name || ' ' || st.last_name) AS player_name,
                se.squad_id, sq.name AS squad_name
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         JOIN squads sq ON sq.id = se.squad_id
         WHERE se.effective_to IS NULL AND st.archived_at IS NULL AND st.status IN ('active', 'trial')
           AND se.squad_id IN (${rosterPlaceholders})
         ORDER BY sq.name ASC, LOWER(st.first_name) ASC, LOWER(st.last_name) ASC`,
      )
      .bind(...visibleSquadIds)
      .all<{
        student_id: string;
        academy_code: string;
        player_name: string;
        squad_id: string;
        squad_name: string;
      }>(),
    db
      .prepare(
        `SELECT student_id, availability, kit_confirmed, travel_consent_id
         FROM tournament_participants
         WHERE tournament_id = ?1 AND squad_id IN (${sqPlaceholders})`,
      )
      .bind(tournamentId, ...visibleSquadIds)
      .all<{
        student_id: string;
        availability: TournamentParticipantItem['availability'];
        kit_confirmed: number;
        travel_consent_id: string | null;
      }>(),
    db
      .prepare(
        `SELECT cr.id, cr.student_id, cr.status
         FROM consent_records cr
         JOIN student_enrollments se ON se.student_id = cr.student_id AND se.effective_to IS NULL
         WHERE cr.form_type = 'travel-consent' AND se.squad_id IN (${rosterPlaceholders})
         ORDER BY CASE WHEN cr.status = 'granted' THEN 0 ELSE 1 END ASC, cr.created_at DESC`,
      )
      .bind(...visibleSquadIds)
      .all<{ id: string; student_id: string; status: NonNullable<TournamentParticipantItem['travelConsentStatus']> }>(),
  ]);

  const participantMap = new Map<
    string,
    { availability: TournamentParticipantItem['availability']; kitConfirmed: boolean; travelConsentId: string | null }
  >();
  for (const p of participantsRes.results ?? []) {
    participantMap.set(p.student_id, {
      availability: p.availability,
      kitConfirmed: p.kit_confirmed === 1,
      travelConsentId: p.travel_consent_id,
    });
  }

  const consentByStudent = new Map<string, { id: string; status: NonNullable<TournamentParticipantItem['travelConsentStatus']> }>();
  for (const c of consentsRes.results ?? []) {
    if (!consentByStudent.has(c.student_id)) {
      consentByStudent.set(c.student_id, { id: c.id, status: c.status });
    }
  }

  const participants: TournamentParticipantItem[] = (rosterRes.results ?? []).map((r) => {
    const saved = participantMap.get(r.student_id);
    const consent = consentByStudent.get(r.student_id);
    return {
      studentId: r.student_id,
      academyCode: r.academy_code,
      playerName: r.player_name,
      squadId: r.squad_id,
      squadName: r.squad_name,
      availability: saved?.availability ?? 'invited',
      kitConfirmed: saved?.kitConfirmed ?? false,
      ...(saved?.travelConsentId || consent?.id ? { travelConsentId: saved?.travelConsentId ?? consent?.id } : {}),
      ...(consent ? { travelConsentStatus: consent.status } : {}),
    };
  });

  return {
    tournament: mapTournamentRow(
      row,
      allSquadIds,
      allSquads.map((s) => s.squad_name),
    ),
    squads: visibleSquads.map((s) => ({
      squadId: s.squad_id,
      squadName: s.squad_name,
      ...(s.matchday_coach_id ? { matchdayCoachId: s.matchday_coach_id } : {}),
      ...(s.coach_name ? { coachName: s.coach_name } : {}),
      ...(s.reporting_time ? { reportingTime: s.reporting_time } : {}),
      ...(s.kit_override ? { kitOverride: s.kit_override } : {}),
    })),
    matches: (matchesRes.results ?? []).map((m) => ({
      id: m.id,
      tournamentId: m.tournament_id,
      squadId: m.squad_id,
      squadName: m.squad_name,
      matchDate: m.match_date,
      reportingTime: m.reporting_time,
      kickoffTime: m.kickoff_time,
      opponentName: m.opponent_name,
      ...(m.pitch_name ? { pitchName: m.pitch_name } : {}),
      ...(m.match_format ? { matchFormat: m.match_format } : {}),
      status: m.status,
      ...(m.result_summary ? { resultSummary: m.result_summary } : {}),
      ...(m.notes ? { notes: m.notes } : {}),
    })),
    participants,
  };
}

export async function createTournament(
  db: D1Database,
  actor: AuthUser,
  input: CreateTournamentInput,
  ipAddress: string | null,
): Promise<TournamentSummaryItem> {
  const uniqueSquadIds = [...new Set(input.squadIds)];
  const placeholders = uniqueSquadIds.map((_, i) => `?${i + 1}`).join(', ');
  const squadsRes = await db
    .prepare(`SELECT id, name FROM squads WHERE is_active = 1 AND id IN (${placeholders})`)
    .bind(...uniqueSquadIds)
    .all<{ id: string; name: string }>();

  const validSquads = squadsRes.results ?? [];
  if (validSquads.length !== uniqueSquadIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'One or more selected squads do not exist or are inactive.');
  }

  if (input.coordinatorUserId) {
    const coord = await db.prepare('SELECT id FROM users WHERE id = ?1 AND is_active = 1').bind(input.coordinatorUserId).first<{ id: string }>();
    if (!coord) throw new AppError(400, 'VALIDATION_ERROR', 'Coordinator user does not exist or is inactive.');
  }

  const id = createId('trn');
  const now = nowUTC();

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO tournaments (
           id, name, start_date, end_date, venue, venue_address, venue_map_url,
           default_reporting_time, kit_requirements, organizer_name, organizer_phone,
           coordinator_user_id, emergency_contact_phone, entry_status, notes, archived_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, NULL, ?16, ?16)`,
      )
      .bind(
        id,
        input.name,
        input.startDate,
        input.endDate,
        input.venue,
        input.venueAddress ?? null,
        input.venueMapUrl ?? null,
        input.defaultReportingTime ?? null,
        input.kitRequirements ?? null,
        input.organizerName ?? null,
        input.organizerPhone ?? null,
        input.coordinatorUserId ?? null,
        input.emergencyContactPhone ?? null,
        input.entryStatus,
        input.notes ?? null,
        now,
      ),
  ];

  for (const sq of validSquads) {
    statements.push(
      db
        .prepare(
          `INSERT INTO tournament_squads (
             tournament_id, squad_id, matchday_coach_id, reporting_time, kit_override, created_at, updated_at
           ) VALUES (?1, ?2, NULL, ?3, NULL, ?4, ?4)`,
        )
        .bind(id, sq.id, input.defaultReportingTime ?? null, now),
    );
  }

  statements.push(
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'tournament',
      action: 'tournament.created',
      entityType: 'tournament',
      entityId: id,
      summary: `Created tournament ${input.name} at ${input.venue}`,
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  const list = await listTournaments(db, actor, true);
  const found = list.find((t) => t.id === id);
  if (!found) throw new AppError(500, 'INTERNAL_ERROR', 'Created tournament could not be loaded.');
  return found;
}

export async function updateTournament(
  db: D1Database,
  actor: AuthUser,
  tournamentId: string,
  input: UpdateTournamentInput,
  ipAddress: string | null,
) {
  const existing = await db
    .prepare('SELECT * FROM tournaments WHERE id = ?1 AND archived_at IS NULL')
    .bind(tournamentId)
    .first<Record<string, string | null>>();
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Tournament not found.');

  const nextStart = input.startDate ?? existing.start_date!;
  const nextEnd = input.endDate ?? existing.end_date!;
  if (nextEnd < nextStart) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End date must be on or after start date.', {
      endDate: 'End date must be on or after start date.',
    });
  }

  const now = nowUTC();
  await db.batch([
    db
      .prepare(
        `UPDATE tournaments
         SET name = ?1, start_date = ?2, end_date = ?3, venue = ?4, venue_address = ?5,
             venue_map_url = ?6, default_reporting_time = ?7, kit_requirements = ?8,
             organizer_name = ?9, organizer_phone = ?10, coordinator_user_id = ?11,
             emergency_contact_phone = ?12, entry_status = ?13, notes = ?14, updated_at = ?15
         WHERE id = ?16`,
      )
      .bind(
        input.name ?? existing.name,
        nextStart,
        nextEnd,
        input.venue ?? existing.venue,
        input.venueAddress !== undefined ? input.venueAddress : existing.venue_address,
        input.venueMapUrl !== undefined ? input.venueMapUrl : existing.venue_map_url,
        input.defaultReportingTime !== undefined ? input.defaultReportingTime : existing.default_reporting_time,
        input.kitRequirements !== undefined ? input.kitRequirements : existing.kit_requirements,
        input.organizerName !== undefined ? input.organizerName : existing.organizer_name,
        input.organizerPhone !== undefined ? input.organizerPhone : existing.organizer_phone,
        input.coordinatorUserId !== undefined ? input.coordinatorUserId : existing.coordinator_user_id,
        input.emergencyContactPhone !== undefined ? input.emergencyContactPhone : existing.emergency_contact_phone,
        input.entryStatus ?? existing.entry_status,
        input.notes !== undefined ? input.notes : existing.notes,
        now,
        tournamentId,
      ),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'tournament',
      action: 'tournament.updated',
      entityType: 'tournament',
      entityId: tournamentId,
      summary: `Updated tournament ${input.name ?? existing.name}`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  const list = await listTournaments(db, actor, true);
  return list.find((t) => t.id === tournamentId)!;
}

export async function createTournamentMatch(
  db: D1Database,
  actor: AuthUser,
  tournamentId: string,
  input: CreateTournamentMatchInput,
  ipAddress: string | null,
): Promise<TournamentMatchItem> {
  const [tournament, squadLink] = await Promise.all([
    db.prepare('SELECT id, name FROM tournaments WHERE id = ?1 AND archived_at IS NULL').bind(tournamentId).first<{ id: string; name: string }>(),
    db
      .prepare(
        `SELECT ts.squad_id, sq.name AS squad_name
         FROM tournament_squads ts
         JOIN squads sq ON sq.id = ts.squad_id
         WHERE ts.tournament_id = ?1 AND ts.squad_id = ?2`,
      )
      .bind(tournamentId, input.squadId)
      .first<{ squad_id: string; squad_name: string }>(),
  ]);

  if (!tournament) throw new AppError(404, 'NOT_FOUND', 'Tournament not found.');
  if (!squadLink) {
    throw new AppError(400, 'VALIDATION_ERROR', 'This squad is not entered in this tournament.', {
      squadId: 'Choose a squad entered in this tournament.',
    });
  }

  const id = createId('tmat');
  const now = nowUTC();

  await db.batch([
    db
      .prepare(
        `INSERT INTO tournament_matches (
           id, tournament_id, squad_id, match_date, reporting_time, kickoff_time,
           opponent_name, pitch_name, match_format, status, result_summary, notes, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'scheduled', NULL, ?10, ?11, ?11)`,
      )
      .bind(
        id,
        tournamentId,
        input.squadId,
        input.matchDate,
        input.reportingTime,
        input.kickoffTime,
        input.opponentName,
        input.pitchName ?? null,
        input.matchFormat ?? null,
        input.notes ?? null,
        now,
      ),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'tournament',
      action: 'tournament_match.created',
      entityType: 'tournament_match',
      entityId: id,
      summary: `Scheduled ${squadLink.squad_name} vs ${input.opponentName} (${tournament.name})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  return {
    id,
    tournamentId,
    squadId: input.squadId,
    squadName: squadLink.squad_name,
    matchDate: input.matchDate,
    reportingTime: input.reportingTime,
    kickoffTime: input.kickoffTime,
    opponentName: input.opponentName,
    ...(input.pitchName ? { pitchName: input.pitchName } : {}),
    ...(input.matchFormat ? { matchFormat: input.matchFormat } : {}),
    status: 'scheduled',
    ...(input.notes ? { notes: input.notes } : {}),
  };
}

export async function updateTournamentMatch(
  db: D1Database,
  actor: AuthUser,
  tournamentId: string,
  matchId: string,
  input: UpdateTournamentMatchInput,
  ipAddress: string | null,
): Promise<TournamentMatchItem> {
  const existing = await db
    .prepare(
      `SELECT tm.*, sq.name AS squad_name
       FROM tournament_matches tm
       JOIN squads sq ON sq.id = tm.squad_id
       WHERE tm.id = ?1 AND tm.tournament_id = ?2`,
    )
    .bind(matchId, tournamentId)
    .first<{
      id: string;
      tournament_id: string;
      squad_id: string;
      squad_name: string;
      match_date: string;
      reporting_time: string;
      kickoff_time: string;
      opponent_name: string;
      pitch_name: string | null;
      match_format: string | null;
      status: TournamentMatchItem['status'];
      result_summary: string | null;
      notes: string | null;
    }>();

  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Match not found.');

  const nextReport = input.reportingTime ?? existing.reporting_time;
  const nextKickoff = input.kickoffTime ?? existing.kickoff_time;
  if (nextKickoff < nextReport) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Kickoff time must be on or after reporting time.', {
      kickoffTime: 'Kickoff time must be on or after reporting time.',
    });
  }

  const now = nowUTC();
  const nextDate = input.matchDate ?? existing.match_date;
  const nextOpp = input.opponentName ?? existing.opponent_name;
  const nextPitch = input.pitchName !== undefined ? input.pitchName : existing.pitch_name;
  const nextFmt = input.matchFormat !== undefined ? input.matchFormat : existing.match_format;
  const nextStatus = input.status ?? existing.status;
  const nextResult = input.resultSummary !== undefined ? input.resultSummary : existing.result_summary;
  const nextNotes = input.notes !== undefined ? input.notes : existing.notes;

  await db.batch([
    db
      .prepare(
        `UPDATE tournament_matches
         SET match_date = ?1, reporting_time = ?2, kickoff_time = ?3, opponent_name = ?4,
             pitch_name = ?5, match_format = ?6, status = ?7, result_summary = ?8, notes = ?9, updated_at = ?10
         WHERE id = ?11`,
      )
      .bind(nextDate, nextReport, nextKickoff, nextOpp, nextPitch, nextFmt, nextStatus, nextResult, nextNotes, now, matchId),
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'tournament',
      action: 'tournament_match.updated',
      entityType: 'tournament_match',
      entityId: matchId,
      summary: `Updated match ${existing.squad_name} vs ${nextOpp} (${nextStatus})`,
      ipAddress,
      createdAt: now,
    }),
  ]);

  return {
    id: existing.id,
    tournamentId: existing.tournament_id,
    squadId: existing.squad_id,
    squadName: existing.squad_name,
    matchDate: nextDate,
    reportingTime: nextReport,
    kickoffTime: nextKickoff,
    opponentName: nextOpp,
    ...(nextPitch ? { pitchName: nextPitch } : {}),
    ...(nextFmt ? { matchFormat: nextFmt } : {}),
    status: nextStatus,
    ...(nextResult ? { resultSummary: nextResult } : {}),
    ...(nextNotes ? { notes: nextNotes } : {}),
  };
}

export async function upsertTournamentParticipants(
  db: D1Database,
  auth: AuthUser,
  tournamentId: string,
  input: UpsertTournamentParticipantsInput,
  ipAddress: string | null,
) {
  if (auth.role === 'coach' && !auth.squadIds.includes(input.squadId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage matchday availability for your assigned squads.');
  }

  const squadLink = await db
    .prepare(
      `SELECT ts.squad_id, sq.name AS squad_name
       FROM tournament_squads ts
       JOIN squads sq ON sq.id = ts.squad_id
       WHERE ts.tournament_id = ?1 AND ts.squad_id = ?2`,
    )
    .bind(tournamentId, input.squadId)
    .first<{ squad_id: string; squad_name: string }>();
  if (!squadLink) throw new AppError(400, 'VALIDATION_ERROR', 'Squad is not part of this tournament.');

  const rosterRes = await db
    .prepare(
      `SELECT se.student_id
       FROM student_enrollments se
       JOIN students st ON st.id = se.student_id
       WHERE se.squad_id = ?1 AND se.effective_to IS NULL AND st.archived_at IS NULL`,
    )
    .bind(input.squadId)
    .all<{ student_id: string }>();
  const validStudents = new Set((rosterRes.results ?? []).map((r) => r.student_id));

  for (const e of input.entries) {
    if (!validStudents.has(e.studentId)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Player ${e.studentId} is not currently enrolled in ${squadLink.squad_name}.`);
    }
  }

  const consentsRes = await db
    .prepare(
      `SELECT id, student_id
       FROM consent_records
       WHERE form_type = 'travel-consent' AND status = 'granted'
       ORDER BY signed_at DESC`,
    )
    .all<{ id: string; student_id: string }>();
  const consentMap = new Map<string, string>();
  for (const c of consentsRes.results ?? []) {
    if (!consentMap.has(c.student_id)) consentMap.set(c.student_id, c.id);
  }

  const now = nowUTC();
  const statements: D1PreparedStatement[] = [];
  for (const e of input.entries) {
    statements.push(
      db
        .prepare(
          `INSERT INTO tournament_participants (
             id, tournament_id, squad_id, student_id, availability, kit_confirmed, travel_consent_id, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
           ON CONFLICT (tournament_id, student_id) DO UPDATE SET
             squad_id = excluded.squad_id,
             availability = excluded.availability,
             kit_confirmed = excluded.kit_confirmed,
             travel_consent_id = COALESCE(excluded.travel_consent_id, tournament_participants.travel_consent_id),
             updated_at = excluded.updated_at`,
        )
        .bind(
          createId('tpt'),
          tournamentId,
          input.squadId,
          e.studentId,
          e.availability,
          e.kitConfirmed ? 1 : 0,
          consentMap.get(e.studentId) ?? null,
          now,
        ),
    );
  }

  statements.push(
    buildAuditStatement(db, {
      actorUserId: auth.id,
      actorName: auth.name,
      category: 'tournament',
      action: 'tournament_participants.updated',
      entityType: 'tournament',
      entityId: tournamentId,
      summary: `Updated ${input.entries.length} matchday entries for ${squadLink.squad_name}`,
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);
  return getTournamentDetail(db, auth, tournamentId);
}
