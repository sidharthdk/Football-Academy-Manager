import { Link } from 'react-router';
import { CalendarDays, ChevronRight, MapPin, Phone, Trophy } from 'lucide-react';
import { getCoachDashboard, isAttendanceComplete } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import {
  formatLongDate,
  formatPhone,
  formatShortDate,
  formatTimeRange,
  phoneHref,
  pluralise,
  relativeDay,
} from '@/lib/format';
import { sessionStatusMeta } from '@/lib/status';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';

export function CoachDashboard({ coachId }: { coachId: string }) {
  const { status, data, error, reload } = useResource(`coach-dashboard:${coachId}`, (signal) =>
    getCoachDashboard(coachId, signal),
  );

  if (status === 'loading') {
    return (
      <div>
        <PageHeader title="Coach dashboard" description="Loading your squads and sessions…" />
        <LoadingRegion label="Loading coach dashboard">
          <div className="grid gap-6 lg:grid-cols-12">
            <Panel className="lg:col-span-7" bodyClassName="p-5 space-y-4">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </Panel>
            <Panel className="lg:col-span-5" bodyClassName="p-5 space-y-4">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </Panel>
          </div>
        </LoadingRegion>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div>
        <PageHeader title="Coach dashboard" />
        <Panel>
          <ErrorState title="Could not load coach dashboard" error={error} onRetry={reload} />
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach dashboard"
        description={`${data.coach.name} · ${formatLongDate(data.date)} · Assigned squads`}
        actions={
          <ButtonLink to="/attendance" variant="primary">
            Mark attendance
          </ButtonLink>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Coach's sessions today */}
        <Panel
          className="lg:col-span-7"
          title="Your sessions today"
          titleId="coach-sessions-heading"
          description={`${pluralise(data.sessionsToday.length, 'session')} scheduled for your squads`}
          action={
            <Link to="/attendance" className="text-label font-medium text-accent-ink hover:underline">
              Full schedule
            </Link>
          }
        >
          {data.sessionsToday.length === 0 ? (
            <EmptyState
              title="No sessions today for your squads"
              description="Check the Attendance & Sessions schedule to review past registers or upcoming training days."
              action={<ButtonLink to="/attendance">View schedule</ButtonLink>}
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {data.sessionsToday.map((s) => {
                const complete = isAttendanceComplete(s);
                const statusMeta =
                  s.status === 'cancelled'
                    ? sessionStatusMeta.cancelled
                    : complete
                      ? sessionStatusMeta.completed
                      : s.markedCount > 0
                        ? { label: `${s.markedCount}/${s.rosterCount} marked`, tone: 'warning' as const }
                        : { label: 'Mark attendance', tone: 'accent' as const };
                return (
                  <li key={s.id}>
                    <Link
                      to={`/attendance?date=${s.date}&session=${s.id}`}
                      className="flex flex-col gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-surface-muted sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="tabular text-label font-medium text-ink-secondary">
                            {formatTimeRange(s.startTime, s.endTime)}
                          </span>
                          <span className="text-body font-medium text-ink">{s.squadName}</span>
                        </div>
                        <p className="mt-1 inline-flex items-center gap-1 text-meta text-ink-secondary">
                          <MapPin className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                          {s.locationName} · {pluralise(s.rosterCount, 'player')}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        {s.status !== 'cancelled' && (
                          <div className="hidden w-24 sm:block">
                            <ProgressBar
                              value={s.markedCount}
                              max={s.rosterCount}
                              label={`${s.squadName} attendance`}
                              tone={complete ? 'success' : 'accent'}
                            />
                          </div>
                        )}
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                        <ChevronRight className="hidden size-4 text-ink-tertiary sm:block" aria-hidden="true" />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {/* Assigned squads */}
        <Panel
          className="lg:col-span-5"
          title="Assigned squads"
          titleId="coach-squads-heading"
          description="14-day attendance rate and next session"
        >
          {data.squads.length === 0 ? (
            <EmptyState title="No squads assigned" description="Ask an administrator to assign your squads in Settings." />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {data.squads.map((sq) => (
                <li key={sq.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Link
                        to={`/players?squad=${sq.id}`}
                        className="text-body font-medium text-ink hover:text-accent-ink hover:underline"
                      >
                        {sq.name}
                      </Link>
                      <p className="mt-0.5 text-meta text-ink-secondary">
                        {sq.ageGroup} · {pluralise(sq.playerCount, 'player')}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="tabular text-heading text-ink">
                        {sq.recentAttendanceRate === null ? '—' : `${Math.round(sq.recentAttendanceRate * 100)}%`}
                      </p>
                      <p className="text-meta text-ink-secondary">14-day attendance</p>
                    </div>
                  </div>
                  {sq.nextSession && (
                    <p className="mt-2 text-meta text-ink-secondary">
                      Next: {relativeDay(sq.nextSession.date, data.date)} at {formatTimeRange(sq.nextSession.startTime, sq.nextSession.endTime)} ·{' '}
                      {sq.nextSession.locationName}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Players to check in on */}
        <Panel
          className="lg:col-span-7"
          title="Players to check in on"
          titleId="coach-followup-heading"
          description="Players marked absent in recent completed sessions"
        >
          {data.playersToFollowUp.length === 0 ? (
            <EmptyState
              title="No recent absences to follow up"
              description="All players in your assigned squads have strong recent attendance."
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {data.playersToFollowUp.map(({ player, missed, of }) => (
                <li key={player.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={player.fullName} src={player.photoUrl} size="sm" />
                    <div className="min-w-0">
                      <Link
                        to={`/players/${player.id}`}
                        className="block truncate text-table font-medium text-ink hover:text-accent-ink hover:underline"
                      >
                        {player.fullName}
                      </Link>
                      <p className="truncate text-meta text-ink-secondary">
                        {player.squadName} · Missed {missed} of last {of} sessions
                      </p>
                    </div>
                  </div>
                  <a
                    href={phoneHref(player.guardian.phone)}
                    aria-label={`Call ${player.guardian.name} (${formatPhone(player.guardian.phone)})`}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-line-subtle px-2.5 text-meta font-medium text-ink hover:bg-fill"
                  >
                    <Phone className="size-3.5 text-ink-secondary" aria-hidden="true" />
                    <span className="hidden sm:inline">{player.guardian.name}</span>
                    <span className="sm:hidden">Call</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Tournaments involving coach's squads */}
        <Panel className="lg:col-span-5" title="Squad tournaments" titleId="coach-tournaments-heading">
          {data.tournaments.length === 0 ? (
            <EmptyState
              icon={<Trophy className="size-5" />}
              title="No upcoming tournaments"
              description="Fixtures involving your squads will appear here."
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {data.tournaments.map((t) => (
                <li key={t.id} className="px-4 py-3.5 sm:px-5">
                  <p className="text-table font-medium text-ink">{t.name}</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-meta text-ink-secondary">
                    <CalendarDays className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                    {formatShortDate(t.startDate)} ({relativeDay(t.startDate, data.date)})
                  </p>
                  <p className="mt-0.5 text-meta text-ink-secondary">{t.venue}</p>
                  <p className="mt-1 text-meta text-ink-secondary">Squads: {t.squadNames.join(', ')}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
