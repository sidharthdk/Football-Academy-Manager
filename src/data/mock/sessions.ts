import type { AttendanceStatus, Player, TrainingSession, Weekday } from '@/types/domain';
import { addDays, parseISODate, todayISO } from '@/lib/format';
import { createRandom } from './random';
import { batches, squads } from './reference';

const WEEKDAYS: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[parseISODate(date).getDay()] ?? 'Mon';
}

/** Players expected at a squad's sessions (active + on trial). */
export function rosterFor(squadId: string, players: Player[]): Player[] {
  return players.filter((p) => p.squadId === squadId && (p.status === 'active' || p.status === 'trial'));
}

function randomStatus(rand: ReturnType<typeof createRandom>): AttendanceStatus {
  const r = rand.next();
  if (r < 0.82) return 'present';
  if (r < 0.9) return 'late';
  if (r < 0.95) return 'excused';
  return 'absent';
}

/**
 * Generates sessions from 21 days ago to 10 days ahead. Today's sessions are
 * given a realistic mix: one complete, one part-marked, one cancelled (rain),
 * the rest not yet started. SAMPLE DATA.
 */
export function generateSessions(players: Player[], today = todayISO()): TrainingSession[] {
  const rand = createRandom(4242);
  const sessions: TrainingSession[] = [];

  for (let offset = -21; offset <= 10; offset++) {
    const date = addDays(today, offset);
    const weekday = weekdayOf(date);

    const daySessions: TrainingSession[] = [];
    for (const squad of squads) {
      const batch = batches.find((b) => b.id === squad.batchId);
      if (!batch || !batch.days.includes(weekday)) continue;

      const session: TrainingSession = {
        id: `ses-${date}-${squad.id}`,
        date,
        batchId: batch.id,
        squadId: squad.id,
        locationId: batch.locationId,
        coachId: squad.coachId,
        startTime: batch.startTime,
        endTime: batch.endTime,
        status: 'scheduled',
        attendance: {},
      };

      if (offset < 0) {
        if (rand.chance(0.04)) {
          session.status = 'cancelled';
          session.cancellationReason = 'Ground waterlogged after heavy rain';
        } else {
          session.status = 'completed';
          for (const p of rosterFor(squad.id, players)) session.attendance[p.id] = randomStatus(rand);
          session.attendanceSavedAt = `${date}T${batch.endTime}:00+05:30`;
        }
      }
      daySessions.push(session);
    }

    if (offset === 0) {
      daySessions.sort((a, b) => a.startTime.localeCompare(b.startTime));
      daySessions.forEach((session, index) => {
        const roster = rosterFor(session.squadId, players);
        if (index === 0) {
          session.status = 'completed';
          for (const p of roster) session.attendance[p.id] = randomStatus(rand);
          session.attendanceSavedAt = `${date}T${session.endTime}:00+05:30`;
        } else if (index === 1) {
          roster.slice(0, Math.ceil(roster.length * 0.6)).forEach((p) => {
            session.attendance[p.id] = randomStatus(rand);
          });
          session.attendanceSavedAt = `${date}T${session.startTime}:20+05:30`;
        } else if (index === daySessions.length - 1 && daySessions.length >= 4) {
          session.status = 'cancelled';
          session.cancellationReason = 'Ground waterlogged after heavy rain';
        }
      });
    }

    sessions.push(...daySessions);
  }
  return sessions;
}
