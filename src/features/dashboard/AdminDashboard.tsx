import { useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, ChevronRight, MapPin, Phone, Plus, Trophy } from 'lucide-react';
import { getAdminDashboard, isAttendanceComplete } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { cn } from '@/lib/cn';
import {
  formatINR,
  formatLongDate,
  formatNumber,
  formatPhone,
  formatShortDate,
  formatTime,
  formatTimeRange,
  phoneHref,
  pluralise,
  relativeDay,
  relativeTime,
} from '@/lib/format';
import { enquiryStatusMeta, formTypeLabel, sessionStatusMeta, trialStatusMeta } from '@/lib/status';
import { Badge, type Tone } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';
import type { TournamentItem } from '@/types/views';

const tournamentStatusMeta: Record<TournamentItem['entryStatus'], { label: string; tone: Tone }> = {
  confirmed: { label: 'Entry confirmed', tone: 'success' },
  'pending-confirmation': { label: 'Awaiting confirmation', tone: 'warning' },
  'registration-open': { label: 'Registration open', tone: 'accent' },
};

function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading academy dashboard">
      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-surface border border-line-subtle bg-line-subtle lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="bg-surface p-4 sm:p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-16" />
            <Skeleton className="mt-2 h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel className="lg:col-span-7" bodyClassName="p-5 space-y-4">
          <Skeleton className="h-4 w-44" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </Panel>
        <Panel className="lg:col-span-5" bodyClassName="p-5 space-y-4">
          <Skeleton className="h-4 w-40" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </Panel>
      </div>
    </LoadingRegion>
  );
}

export function AdminDashboard() {
  const { status, data, error, reload } = useResource('admin-dashboard', (signal) => getAdminDashboard(signal));
  const [queueTab, setQueueTab] = useState<'enquiries' | 'trials'>('enquiries');

  if (status === 'loading') {
    return (
      <div>
        <PageHeader title="Academy overview" description="Loading today's schedule and follow-ups…" />
        <DashboardSkeleton />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div>
        <PageHeader title="Academy overview" />
        <Panel>
          <ErrorState title="Could not load dashboard" error={error} onRetry={reload} />
        </Panel>
      </div>
    );
  }

  const { totals, sessions, enquiries, trialsToday, trialsNeedingAction, feeFollowUps, unsignedForms, tournaments, activity } =
    data;
  const runningSessions = totals.sessionsToday - totals.sessionsCancelled;
  const attentionCount = enquiries.overdue.length + trialsNeedingAction.length + feeFollowUps.overdue.length;
  const enquiryQueue = [...enquiries.overdue, ...enquiries.newToday.filter((e) => !enquiries.overdue.some((o) => o.id === e.id))];
  const feeQueue = [...feeFollowUps.overdue, ...feeFollowUps.dueSoon].slice(0, 6);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academy overview"
        description={`${formatLongDate(data.date)} · Chennai Academy Operations`}
        actions={
          <>
            <ButtonLink to="/attendance" variant="secondary">
              Mark attendance
            </ButtonLink>
            <ButtonLink to="/players?new=1" variant="primary" icon={<Plus className="size-4" aria-hidden="true" />}>
              Add player
            </ButtonLink>
          </>
        }
      />

      {/* Operational summary strip — 4 links into live workflows */}
      <section aria-label="Today at a glance">
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-surface border border-line-subtle bg-line-subtle sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/players?status=active"
            className="group block border-t-2 border-t-brand-blue bg-surface p-4 transition-colors duration-150 hover:bg-surface-muted sm:p-5"
          >
            <p className="text-label text-ink-secondary">Active players</p>
            <p className="font-display tabular mt-1.5 text-figure text-ink">{formatNumber(totals.activePlayers)}</p>
            <p className="mt-1 text-meta text-ink-secondary">{pluralise(totals.trialPlayers, 'player')} on trial</p>
          </Link>

          <Link
            to="/attendance"
            className="group block border-t-2 border-t-brand-sky bg-surface p-4 transition-colors duration-150 hover:bg-surface-muted sm:p-5"
          >
            <p className="text-label text-ink-secondary">Attendance completion</p>
            <p className="font-display tabular mt-1.5 text-figure text-ink">
              {totals.sessionsAttendanceComplete} of {runningSessions}
            </p>
            <p className="mt-1 text-meta text-ink-secondary">
              {totals.sessionsCancelled > 0
                ? `${pluralise(totals.sessionsCancelled, 'session')} cancelled today`
                : 'All scheduled sessions running'}
            </p>
          </Link>

          <Link
            to="/attendance"
            className="group block border-t-2 border-t-brand-blue bg-surface p-4 transition-colors duration-150 hover:bg-surface-muted sm:p-5"
          >
            <p className="text-label text-ink-secondary">Players present</p>
            <p className="font-display tabular mt-1.5 text-figure text-ink">
              {formatNumber(totals.playersPresent)}
              <span className="text-body font-normal text-ink-secondary"> / {formatNumber(totals.playersExpected)}</span>
            </p>
            <p className="mt-1 text-meta text-ink-secondary">{formatNumber(totals.playersMarked)} marked so far</p>
          </Link>

          <a
            href="#attention-queues"
            className="group block border-t-2 border-t-brand-amber bg-surface p-4 transition-colors duration-150 hover:bg-surface-muted sm:p-5"
          >
            <p className="text-label text-ink-secondary">Needs follow-up</p>
            <p className="font-display tabular mt-1.5 text-figure text-ink">{formatNumber(attentionCount)}</p>
            <p className="mt-1 text-meta text-ink-secondary">
              {enquiries.overdue.length} enquiries · {trialsNeedingAction.length} trials · {feeFollowUps.overdue.length} fees
            </p>
          </a>
        </div>
      </section>

      {/* Primary operational row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Today's training sessions */}
        <Panel
          className="lg:col-span-7"
          title="Today's training sessions"
          titleId="today-sessions-heading"
          description={`${pluralise(totals.sessionsToday, 'session')} scheduled across Chennai grounds`}
          action={
            <Link to="/attendance" className="text-label font-medium text-accent-ink hover:underline">
              Open register
            </Link>
          }
        >
          {sessions.length === 0 ? (
            <EmptyState
              title="No sessions scheduled today"
              description="Training batches run on their assigned weekdays. Open the register to view another day."
              action={<ButtonLink to="/attendance">View schedule</ButtonLink>}
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {sessions.map((s) => {
                const complete = isAttendanceComplete(s);
                const statusMeta =
                  s.status === 'cancelled'
                    ? sessionStatusMeta.cancelled
                    : complete
                      ? sessionStatusMeta.completed
                      : s.markedCount > 0
                        ? { label: `${s.markedCount}/${s.rosterCount} marked`, tone: 'warning' as const }
                        : { label: 'Not started', tone: 'neutral' as const };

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
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-secondary">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                            {s.locationName}
                          </span>
                          <span>Coach {s.coachName}</span>
                        </div>
                        {s.status === 'cancelled' && s.cancellationReason && (
                          <p className="mt-1 text-meta text-error-ink">Cancelled: {s.cancellationReason}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-3 self-start sm:self-center">
                        {s.status !== 'cancelled' && (
                          <div className="hidden w-24 sm:block">
                            <ProgressBar
                              value={s.markedCount}
                              max={s.rosterCount}
                              label={`${s.squadName} attendance completion`}
                              tone={complete ? 'success' : 'accent'}
                            />
                            <p className="tabular mt-1 text-right text-meta text-ink-secondary">
                              {s.attendedCount} present
                            </p>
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

        {/* Enquiries & Trials */}
        <Panel
          className="lg:col-span-5"
          title="Enquiries & trials"
          titleId="attention-queues"
          description={`${enquiries.open} open enquiries · ${trialsToday.length} trials today`}
          action={
            <div className="inline-flex rounded-control border border-line-subtle bg-canvas p-0.5" role="tablist" aria-label="Enquiries and trials">
              <button
                type="button"
                role="tab"
                aria-selected={queueTab === 'enquiries'}
                onClick={() => setQueueTab('enquiries')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-meta font-medium transition-colors duration-150',
                  queueTab === 'enquiries' ? 'bg-surface text-ink' : 'text-ink-secondary hover:text-ink',
                )}
              >
                Enquiries ({enquiryQueue.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={queueTab === 'trials'}
                onClick={() => setQueueTab('trials')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-meta font-medium transition-colors duration-150',
                  queueTab === 'trials' ? 'bg-surface text-ink' : 'text-ink-secondary hover:text-ink',
                )}
              >
                Trials ({trialsToday.length + trialsNeedingAction.length})
              </button>
            </div>
          }
        >
          {queueTab === 'enquiries' ? (
            enquiryQueue.length === 0 ? (
              <EmptyState title="No new or overdue enquiries" description="All recent parent enquiries have been followed up." />
            ) : (
              <div>
                <div className="flex flex-wrap items-center gap-2 border-b border-line-subtle px-4 py-2.5 sm:px-5">
                  <Badge tone={enquiries.overdue.length > 0 ? 'error' : 'neutral'}>
                    {pluralise(enquiries.overdue.length, 'overdue', 'overdue')}
                  </Badge>
                  <Badge tone={enquiries.newToday.length > 0 ? 'accent' : 'neutral'}>
                    {enquiries.newToday.length} new today
                  </Badge>
                </div>
                <ul className="divide-y divide-line-subtle">
                  {enquiryQueue.slice(0, 6).map((enq) => {
                    const isOverdue = enq.followUpDue < data.date;
                    const meta = enquiryStatusMeta[enq.status];
                    return (
                      <li key={enq.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-table font-medium text-ink">{enq.childName}</span>
                            <span className="text-meta text-ink-secondary">{enq.ageGroup}</span>
                            <Badge tone={isOverdue ? 'error' : meta.tone}>
                              {isOverdue ? `Due ${relativeDay(enq.followUpDue, data.date)}` : meta.label}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-meta text-ink-secondary">
                            {enq.guardianName} · {enq.source}
                          </p>
                        </div>
                        <a
                          href={phoneHref(enq.phone)}
                          aria-label={`Call ${enq.guardianName} at ${formatPhone(enq.phone)}`}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-line-subtle px-2.5 text-meta font-medium text-ink hover:bg-fill"
                        >
                          <Phone className="size-3.5 text-ink-secondary" aria-hidden="true" />
                          <span className="hidden sm:inline">Call</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
                <div className="border-t border-line-subtle px-4 py-2.5 sm:px-5">
                  <Link to="/enquiries" className="text-label font-medium text-accent-ink hover:underline">
                    View Enquiries & Trials module
                  </Link>
                </div>
              </div>
            )
          ) : (
            <div className="divide-y divide-line-subtle">
              <div className="px-4 py-3 sm:px-5">
                <p className="text-label font-medium text-ink">Today's trial bookings</p>
                {trialsToday.length === 0 ? (
                  <p className="mt-1 text-meta text-ink-secondary">No trials scheduled for today.</p>
                ) : (
                  <ul className="mt-2 space-y-2.5">
                    {trialsToday.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-table font-medium text-ink">
                            {t.childName} <span className="font-normal text-ink-secondary">({t.ageGroup})</span>
                          </p>
                          <p className="tabular text-meta text-ink-secondary">
                            {formatTime(t.time)} · {t.locationName}
                          </p>
                        </div>
                        <Badge tone={trialStatusMeta[t.status].tone}>{trialStatusMeta[t.status].label}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="px-4 py-3 sm:px-5">
                <p className="text-label font-medium text-ink">Missed or unconfirmed trials</p>
                {trialsNeedingAction.length === 0 ? (
                  <p className="mt-1 text-meta text-ink-secondary">No missed or unconfirmed trials.</p>
                ) : (
                  <ul className="mt-2 space-y-2.5">
                    {trialsNeedingAction.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-table font-medium text-ink">{t.childName}</span>
                            <Badge tone={trialStatusMeta[t.status].tone}>{trialStatusMeta[t.status].label}</Badge>
                          </div>
                          <p className="text-meta text-ink-secondary">
                            {relativeDay(t.date, data.date)} ({formatShortDate(t.date)}) · {t.locationName}
                          </p>
                        </div>
                        <a
                          href={phoneHref(t.guardianPhone)}
                          aria-label={`Call guardian for ${t.childName}`}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-line-subtle px-2.5 text-meta font-medium text-ink hover:bg-fill"
                        >
                          <Phone className="size-3.5 text-ink-secondary" aria-hidden="true" />
                          <span>Call</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </Panel>
      </div>

      {/* Follow-up queues: Fees & Unsigned Consents */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          className="lg:col-span-6"
          title="Pending fee follow-ups"
          titleId="fee-followups-heading"
          description={`${pluralise(feeFollowUps.overdue.length, 'overdue account')} totalling ${formatINR(feeFollowUps.overdueAmount)}`}
          action={
            <Link to="/fees" className="text-label font-medium text-accent-ink hover:underline">
              Fees module
            </Link>
          }
        >
          {feeQueue.length === 0 ? (
            <EmptyState title="No pending fee follow-ups" description="All term and monthly fees are up to date." />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {feeQueue.map((item) => {
                const isOverdue = item.dueDate < data.date;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Link to={`/players/${item.playerId}`} className="text-table font-medium text-ink hover:text-accent-ink hover:underline">
                          {item.playerName}
                        </Link>
                        <span className="text-meta text-ink-secondary">{item.squadName}</span>
                      </div>
                      <p className="mt-0.5 text-meta text-ink-secondary">
                        {item.period} · {item.guardianName}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <p className="tabular text-table font-medium text-ink">{formatINR(item.amount)}</p>
                        <p className={cn('text-meta', isOverdue ? 'text-error-ink' : 'text-ink-secondary')}>
                          {isOverdue ? `Overdue (${formatShortDate(item.dueDate)})` : `Due ${relativeDay(item.dueDate, data.date)}`}
                        </p>
                      </div>
                      {item.guardianPhone && (
                        <a
                          href={phoneHref(item.guardianPhone)}
                          aria-label={`Call ${item.guardianName} regarding ${item.playerName}'s fee`}
                          className="inline-flex size-8 items-center justify-center rounded-control border border-line-subtle text-ink-secondary hover:bg-fill hover:text-ink"
                        >
                          <Phone className="size-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          className="lg:col-span-6"
          title="Unsigned registration & consent forms"
          titleId="unsigned-forms-heading"
          description={`${pluralise(unsignedForms.length, 'form')} awaiting parent signature`}
          action={
            <Link to="/forms" className="text-label font-medium text-accent-ink hover:underline">
              Forms module
            </Link>
          }
        >
          {unsignedForms.length === 0 ? (
            <EmptyState title="All consent forms signed" description="No registration packets or waivers are pending." />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {unsignedForms.slice(0, 6).map((form) => (
                <li key={form.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <Link to={`/players/${form.playerId}`} className="text-table font-medium text-ink hover:text-accent-ink hover:underline">
                        {form.playerName}
                      </Link>
                      <span className="text-meta text-ink-secondary">{form.squadName}</span>
                    </div>
                    <p className="mt-0.5 text-meta text-ink-secondary">
                      {formTypeLabel[form.type]} · {form.guardianName}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge tone="warning">Unsigned</Badge>
                    <p className="mt-1 text-meta text-ink-secondary">Sent {formatShortDate(form.sentOn)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Upcoming tournaments & recent academy activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          className="lg:col-span-6"
          title="Upcoming tournaments"
          titleId="tournaments-heading"
          action={
            <Link to="/tournaments" className="text-label font-medium text-accent-ink hover:underline">
              All tournaments
            </Link>
          }
        >
          {tournaments.length === 0 ? (
            <EmptyState
              icon={<Trophy className="size-5" />}
              title="No upcoming tournaments"
              description="Scheduled fixtures and inter-academy cups will appear here."
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {tournaments.map((t) => {
                const statusInfo = tournamentStatusMeta[t.entryStatus];
                const dateLabel =
                  t.startDate === t.endDate
                    ? formatShortDate(t.startDate)
                    : `${formatShortDate(t.startDate)} – ${formatShortDate(t.endDate)}`;
                return (
                  <li key={t.id} className="px-4 py-3.5 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-table font-medium text-ink">{t.name}</p>
                      <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-secondary">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                        {dateLabel} ({relativeDay(t.startDate, data.date)})
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                        {t.venue}
                      </span>
                    </div>
                    <p className="mt-1.5 text-meta text-ink-secondary">Squads: {t.squadNames.join(', ')}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          className="lg:col-span-6"
          title="Recent academy activity"
          titleId="activity-heading"
          description="Latest staff updates across sessions, players and forms"
        >
          {activity.length === 0 ? (
            <EmptyState title="No recent activity" description="Updates from coaches and administrators appear here." />
          ) : (
            <ol className="divide-y divide-line-subtle">
              {activity.slice(0, 7).map((entry) => (
                <li key={entry.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-table text-ink">{entry.message}</p>
                    <p className="mt-0.5 text-meta text-ink-secondary">{entry.actor}</p>
                  </div>
                  <time dateTime={entry.at} className="shrink-0 text-meta whitespace-nowrap text-ink-secondary">
                    {relativeTime(entry.at)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
