import type { AttendanceStatus, NewPlayerInput, Player, StaffMember, TrainingSession } from '@/types/domain';
import type {
  AdminDashboardData,
  CoachDashboardData,
  FeeFollowUpItem,
  FormRequestItem,
  PlayerListItem,
  PlayerProfile,
  ReferenceData,
  SessionDetail,
  SessionSummary,
  SquadOverview,
  TournamentItem,
  TrialItem,
} from '@/types/views';
import { addDays, ageGroupFor, daysBetween, todayISO } from '@/lib/format';
import { getDb, reference } from './store';
import { rosterFor } from './mock/sessions';

/**
 * Data-access layer. Every screen talks to the app through these async
 * functions only. They currently resolve against the in-memory mock store
 * with simulated latency; swap the bodies for HTTP calls when the backend
 * exists, keeping the signatures.
 *
 * Developer switches (append to the URL):
 *   ?fail=players,sessions,dashboard,attendance  force errors per resource ('all' for everything)
 *   ?latency=0                                    disable artificial delay
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly resource: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Resource = 'reference' | 'dashboard' | 'players' | 'player' | 'sessions' | 'session' | 'attendance';

function devParams() {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

async function simulate(resource: Resource, signal?: AbortSignal): Promise<void> {
  const params = devParams();
  const latency = params.get('latency');
  const ms = latency !== null ? Number(latency) || 0 : 280 + Math.random() * 380;
  if (ms > 0) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }
  const fail = (params.get('fail') ?? '').split(',');
  if (fail.includes('all') || fail.includes(resource)) {
    throw new ApiError(`The server could not load ${resource}. Check your connection and try again.`, resource);
  }
}

const clone = <T>(value: T): T => structuredClone(value);

/* ---------- lookup helpers ---------- */

const squadById = (id: string) => reference.squads.find((s) => s.id === id);
const batchById = (id: string) => reference.batches.find((b) => b.id === id);
const locationById = (id: string) => reference.locations.find((l) => l.id === id);
const staffById = (id: string) => reference.staff.find((s) => s.id === id);

function toListItem(player: Player): PlayerListItem {
  const batch = batchById(player.batchId);
  return {
    ...player,
    fullName: `${player.firstName} ${player.lastName}`,
    squadName: squadById(player.squadId)?.name ?? 'Unassigned',
    batchName: batch?.name ?? 'Unassigned',
    locationName: locationById(batch?.locationId ?? '')?.name ?? '—',
  };
}

function toSummary(session: TrainingSession, players: Player[]): SessionSummary {
  const roster = rosterFor(session.squadId, players);
  const marks = roster.map((p) => session.attendance[p.id]).filter(Boolean);
  return {
    id: session.id,
    date: session.date,
    squadId: session.squadId,
    squadName: squadById(session.squadId)?.name ?? 'Squad',
    batchId: session.batchId,
    batchName: batchById(session.batchId)?.name ?? 'Batch',
    locationId: session.locationId,
    locationName: locationById(session.locationId)?.name ?? 'Location',
    coachId: session.coachId,
    coachName: staffById(session.coachId)?.name ?? 'Unassigned',
    startTime: session.startTime,
    endTime: session.endTime,
    status: session.status,
    cancellationReason: session.cancellationReason,
    rosterCount: roster.length,
    markedCount: marks.length,
    attendedCount: marks.filter((m) => m === 'present' || m === 'late').length,
  };
}

export function isAttendanceComplete(s: Pick<SessionSummary, 'status' | 'markedCount' | 'rosterCount'>): boolean {
  return s.status === 'completed' || (s.status !== 'cancelled' && s.rosterCount > 0 && s.markedCount >= s.rosterCount);
}

function attendanceRate(sessions: TrainingSession[], playerIds: Set<string>): number | null {
  let attended = 0;
  let total = 0;
  for (const s of sessions) {
    if (s.status !== 'completed') continue;
    for (const [pid, status] of Object.entries(s.attendance)) {
      if (!playerIds.has(pid)) continue;
      total++;
      if (status === 'present' || status === 'late') attended++;
    }
  }
  return total === 0 ? null : attended / total;
}

function tournamentItems(squadFilter?: Set<string>): TournamentItem[] {
  const today = todayISO();
  return getDb()
    .tournaments.filter((t) => t.endDate >= today)
    .filter((t) => !squadFilter || t.squadIds.some((id) => squadFilter.has(id)))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((t) => ({ ...t, squadNames: t.squadIds.map((id) => squadById(id)?.name ?? id) }));
}

/** Squads visible to a staff member: all for admins, assigned for coaches. */
export function visibleSquadIds(user: StaffMember): Set<string> | null {
  return user.role === 'admin' ? null : new Set(user.squadIds);
}

/* ---------- public API ---------- */

export async function getReferenceData(signal?: AbortSignal): Promise<ReferenceData> {
  await simulate('reference', signal);
  return clone({
    locations: reference.locations,
    staff: reference.staff,
    squads: reference.squads.map(({ id, name, ageGroup, coachId }) => ({ id, name, ageGroup, coachId })),
    batches: reference.batches,
  });
}

export async function getAdminDashboard(signal?: AbortSignal): Promise<AdminDashboardData> {
  await simulate('dashboard', signal);
  const db = getDb();
  const today = todayISO();

  const sessions = db.sessions
    .filter((s) => s.date === today)
    .map((s) => toSummary(s, db.players))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const running = sessions.filter((s) => s.status !== 'cancelled');

  const openEnquiries = db.enquiries.filter((e) => e.status === 'new' || e.status === 'contacted');
  const trialItem = (t: (typeof db.trials)[number]): TrialItem => ({
    ...t,
    locationName: locationById(t.locationId)?.name ?? '—',
  });

  const feeItems: FeeFollowUpItem[] = db.fees.map((f) => {
    const player = db.players.find((p) => p.id === f.playerId);
    return {
      ...f,
      playerName: player ? `${player.firstName} ${player.lastName}` : 'Unknown player',
      squadName: squadById(player?.squadId ?? '')?.name ?? '—',
      guardianName: player?.guardian.name ?? '—',
      guardianPhone: player?.guardian.phone ?? '',
    };
  });
  const overdueFees = feeItems.filter((f) => f.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const unsignedForms: FormRequestItem[] = db.forms
    .filter((f) => !f.signed)
    .sort((a, b) => a.sentOn.localeCompare(b.sentOn))
    .map((f) => {
      const player = db.players.find((p) => p.id === f.playerId);
      return {
        ...f,
        playerName: player ? `${player.firstName} ${player.lastName}` : 'Unknown player',
        guardianName: player?.guardian.name ?? '—',
        squadName: squadById(player?.squadId ?? '')?.name ?? '—',
      };
    });

  return clone({
    date: today,
    sessions,
    totals: {
      activePlayers: db.players.filter((p) => p.status === 'active').length,
      trialPlayers: db.players.filter((p) => p.status === 'trial').length,
      sessionsToday: sessions.length,
      sessionsCancelled: sessions.length - running.length,
      sessionsAttendanceComplete: running.filter(isAttendanceComplete).length,
      playersExpected: running.reduce((n, s) => n + s.rosterCount, 0),
      playersPresent: running.reduce((n, s) => n + s.attendedCount, 0),
      playersMarked: running.reduce((n, s) => n + s.markedCount, 0),
    },
    enquiries: {
      open: openEnquiries.length,
      newToday: db.enquiries.filter((e) => e.receivedAt.slice(0, 10) === today),
      overdue: openEnquiries.filter((e) => e.followUpDue < today).sort((a, b) => a.followUpDue.localeCompare(b.followUpDue)),
    },
    trialsToday: db.trials.filter((t) => t.date === today).sort((a, b) => a.time.localeCompare(b.time)).map(trialItem),
    trialsNeedingAction: db.trials
      .filter((t) => t.status === 'missed' || (t.status === 'unconfirmed' && t.date >= today))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(trialItem),
    feeFollowUps: {
      overdue: overdueFees,
      dueSoon: feeItems.filter((f) => f.dueDate >= today && daysBetween(today, f.dueDate) <= 7),
      overdueAmount: overdueFees.reduce((n, f) => n + f.amount, 0),
    },
    unsignedForms,
    tournaments: tournamentItems(),
    activity: [...db.activity].sort((a, b) => b.at.localeCompare(a.at)),
  });
}

export async function getCoachDashboard(coachId: string, signal?: AbortSignal): Promise<CoachDashboardData> {
  await simulate('dashboard', signal);
  const db = getDb();
  const today = todayISO();
  const coach = staffById(coachId);
  if (!coach) throw new ApiError('Your staff profile could not be found.', 'dashboard');
  const mySquads = new Set(coach.squadIds);

  const mine = db.sessions.filter((s) => mySquads.has(s.squadId));
  const sessionsToday = mine
    .filter((s) => s.date === today)
    .map((s) => toSummary(s, db.players))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const since = addDays(today, -14);
  const squads: SquadOverview[] = coach.squadIds.map((squadId) => {
    const squad = squadById(squadId);
    const roster = rosterFor(squadId, db.players);
    const recent = mine.filter((s) => s.squadId === squadId && s.date >= since && s.date < today);
    const next = mine
      .filter((s) => s.squadId === squadId && s.date >= today && s.status !== 'cancelled' && s.status !== 'completed')
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))[0];
    return {
      id: squadId,
      name: squad?.name ?? squadId,
      ageGroup: squad?.ageGroup ?? '',
      playerCount: roster.length,
      recentAttendanceRate: attendanceRate(recent, new Set(roster.map((p) => p.id))),
      nextSession: next ? toSummary(next, db.players) : null,
    };
  });

  // Players who missed 2+ of their squad's last 3 completed sessions
  const playersToFollowUp: CoachDashboardData['playersToFollowUp'] = [];
  for (const squadId of coach.squadIds) {
    const lastThree = mine
      .filter((s) => s.squadId === squadId && s.status === 'completed' && s.date < today)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 3);
    for (const player of rosterFor(squadId, db.players)) {
      const missed = lastThree.filter((s) => s.attendance[player.id] === 'absent').length;
      if (missed >= 1 && lastThree.length > 0) {
        playersToFollowUp.push({ player: toListItem(player), missed, of: lastThree.length });
      }
    }
  }
  playersToFollowUp.sort((a, b) => b.missed - a.missed);

  return clone({
    date: today,
    coach,
    sessionsToday,
    squads,
    playersToFollowUp: playersToFollowUp.slice(0, 8),
    tournaments: tournamentItems(mySquads),
  });
}

export interface PlayerQueryScope {
  squadIds?: Set<string> | null;
}

export async function listPlayers(scope: PlayerQueryScope = {}, signal?: AbortSignal): Promise<PlayerListItem[]> {
  await simulate('players', signal);
  const { squadIds } = scope;
  return clone(
    getDb()
      .players.filter((p) => !squadIds || squadIds.has(p.squadId))
      .map(toListItem)
      .sort((a, b) => a.fullName.localeCompare(b.fullName)),
  );
}

export async function getPlayerProfile(playerId: string, signal?: AbortSignal): Promise<PlayerProfile | null> {
  await simulate('player', signal);
  const db = getDb();
  const player = db.players.find((p) => p.id === playerId);
  if (!player) return null;
  const today = todayISO();
  const squadSessions = db.sessions
    .filter((s) => s.squadId === player.squadId && s.date <= today && s.status !== 'cancelled')
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);
  const squad = squadById(player.squadId);
  return clone({
    ...toListItem(player),
    coachName: staffById(squad?.coachId ?? '')?.name ?? 'Unassigned',
    recentAttendance: squadSessions.map((s) => ({
      sessionId: s.id,
      date: s.date,
      status: s.attendance[player.id] ?? ('unmarked' as const),
    })),
    attendanceRate: attendanceRate(squadSessions, new Set([player.id])),
  });
}

export async function createPlayer(input: NewPlayerInput): Promise<PlayerListItem> {
  await simulate('players');
  const db = getDb();
  const squad = squadById(input.squadId);
  if (!squad) throw new ApiError('Choose a squad that still exists.', 'players');
  const duplicate = db.players.find(
    (p) =>
      p.firstName.toLowerCase() === input.firstName.trim().toLowerCase() &&
      p.lastName.toLowerCase() === input.lastName.trim().toLowerCase() &&
      p.dateOfBirth === input.dateOfBirth,
  );
  if (duplicate) {
    throw new ApiError(
      `${duplicate.firstName} ${duplicate.lastName} with this date of birth is already registered.`,
      'players',
    );
  }
  const nextId = `pl-${String(db.players.length + 1).padStart(4, '0')}`;
  const player: Player = {
    id: nextId,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    dateOfBirth: input.dateOfBirth,
    ageGroup: ageGroupFor(input.dateOfBirth) ?? squad.ageGroup,
    squadId: input.squadId,
    batchId: input.batchId,
    status: 'trial',
    registrationStatus: 'documents-pending',
    guardian: { ...input.guardian, name: input.guardian.name.trim(), email: input.guardian.email?.trim() || undefined },
    joinedOn: todayISO(),
  };
  db.players.push(player);
  db.activity.push({
    id: `act-${Date.now()}`,
    at: new Date().toISOString(),
    actor: 'You',
    kind: 'player',
    message: `Added ${player.firstName} ${player.lastName} to ${squad.name}`,
  });
  return clone(toListItem(player));
}

export interface SessionQuery {
  date: string;
  squadIds?: Set<string> | null;
}

export async function listSessions({ date, squadIds }: SessionQuery, signal?: AbortSignal): Promise<SessionSummary[]> {
  await simulate('sessions', signal);
  const db = getDb();
  return clone(
    db.sessions
      .filter((s) => s.date === date && (!squadIds || squadIds.has(s.squadId)))
      .map((s) => toSummary(s, db.players))
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.squadName.localeCompare(b.squadName)),
  );
}

export async function getSessionDetail(sessionId: string, signal?: AbortSignal): Promise<SessionDetail | null> {
  await simulate('session', signal);
  const db = getDb();
  const session = db.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  return clone({
    ...toSummary(session, db.players),
    roster: rosterFor(session.squadId, db.players).sort((a, b) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`),
    ),
    attendance: session.attendance,
    attendanceSavedAt: session.attendanceSavedAt,
  });
}

function mustFindSession(sessionId: string): TrainingSession {
  const session = getDb().sessions.find((s) => s.id === sessionId);
  if (!session) throw new ApiError('This session no longer exists.', 'attendance');
  return session;
}

export async function saveAttendance(
  sessionId: string,
  attendance: Record<string, AttendanceStatus>,
  actorName: string,
): Promise<SessionDetail> {
  await simulate('attendance');
  const db = getDb();
  const session = mustFindSession(sessionId);
  if (session.status === 'cancelled') throw new ApiError('Attendance cannot be saved for a cancelled session.', 'attendance');
  session.attendance = { ...attendance };
  session.attendanceSavedAt = new Date().toISOString();
  const roster = rosterFor(session.squadId, db.players);
  if (roster.length > 0 && roster.every((p) => session.attendance[p.id])) session.status = 'completed';
  db.activity.push({
    id: `act-${Date.now()}`,
    at: session.attendanceSavedAt,
    actor: actorName,
    kind: 'attendance',
    message: `Saved attendance for ${squadById(session.squadId)?.name ?? 'a squad'}`,
  });
  const detail = await getSessionDetail(sessionId);
  if (!detail) throw new ApiError('This session no longer exists.', 'attendance');
  return detail;
}

export async function cancelSession(sessionId: string, reason: string, actorName: string): Promise<void> {
  await simulate('attendance');
  const db = getDb();
  const session = mustFindSession(sessionId);
  session.status = 'cancelled';
  session.cancellationReason = reason;
  db.activity.push({
    id: `act-${Date.now()}`,
    at: new Date().toISOString(),
    actor: actorName,
    kind: 'session',
    message: `Cancelled ${squadById(session.squadId)?.name ?? 'a'} session: ${reason}`,
  });
}

export async function restoreSession(sessionId: string): Promise<void> {
  await simulate('attendance');
  const db = getDb();
  const session = mustFindSession(sessionId);
  const roster = rosterFor(session.squadId, db.players);
  session.status = roster.length > 0 && roster.every((p) => session.attendance[p.id]) ? 'completed' : 'scheduled';
  session.cancellationReason = undefined;
}
