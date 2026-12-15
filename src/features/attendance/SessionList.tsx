import { CalendarX, MapPin } from 'lucide-react';
import { isAttendanceComplete } from '@/data/api';
import { cn } from '@/lib/cn';
import { formatTimeRange, pluralise } from '@/lib/format';
import { sessionStatusMeta } from '@/lib/status';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';
import type { SessionSummary } from '@/types/views';

export function SessionList({
  sessions,
  status,
  error,
  selectedId,
  onSelect,
  onRetry,
  onResetDate,
  onClearFilters,
  hasFilters,
}: {
  sessions: SessionSummary[];
  status: 'loading' | 'error' | 'success';
  error?: Error;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onResetDate: () => void;
  onClearFilters: () => void;
  hasFilters: boolean;
}) {
  return (
    <Panel
      title="Sessions"
      titleId="sessions-list-heading"
      description={
        status === 'success' ? `${pluralise(sessions.length, 'session')} matching filters` : 'Loading schedule…'
      }
    >
      {status === 'loading' ? (
        <LoadingRegion label="Loading training sessions" className="divide-y divide-line-subtle">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-2 p-4">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-1.5 w-full" />
            </div>
          ))}
        </LoadingRegion>
      ) : status === 'error' ? (
        <ErrorState title="Could not load sessions" error={error} onRetry={onRetry} />
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<CalendarX className="size-5" />}
          title="No training sessions on this date"
          description={
            hasFilters
              ? 'No sessions match the selected ground or batch on this day.'
              : 'Training batches run on their scheduled weekdays.'
          }
          action={
            hasFilters ? (
              <Button onClick={onClearFilters}>Clear ground & batch filters</Button>
            ) : (
              <Button onClick={onResetDate}>Go to today</Button>
            )
          }
        />
      ) : (
        <ul className="divide-y divide-line-subtle" role="list">
          {sessions.map((s) => {
            const active = s.id === selectedId;
            const complete = isAttendanceComplete(s);
            const badge =
              s.status === 'cancelled'
                ? sessionStatusMeta.cancelled
                : complete
                  ? sessionStatusMeta.completed
                  : s.markedCount > 0
                    ? { label: `${s.markedCount}/${s.rosterCount} marked`, tone: 'warning' as const }
                    : { label: 'Not started', tone: 'neutral' as const };

            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(s.id)}
                  className={cn(
                    'block w-full border-l-2 px-4 py-3.5 text-left transition-colors duration-150',
                    active
                      ? 'border-l-accent bg-accent-subtle/45'
                      : 'border-l-transparent hover:bg-surface-muted',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-body font-medium text-ink">{s.squadName}</p>
                      <p className="tabular mt-0.5 text-meta text-ink-secondary">
                        {formatTimeRange(s.startTime, s.endTime)}
                      </p>
                    </div>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta text-ink-secondary">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3 text-ink-tertiary" aria-hidden="true" />
                      {s.locationName}
                    </span>
                    <span>Coach {s.coachName}</span>
                  </div>

                  {s.status !== 'cancelled' && (
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <ProgressBar
                        value={s.markedCount}
                        max={s.rosterCount}
                        label={`${s.squadName} attendance progress`}
                        tone={complete ? 'success' : 'accent'}
                        className="flex-1"
                      />
                      <span className="tabular shrink-0 text-meta text-ink-secondary">
                        {s.markedCount}/{s.rosterCount}
                      </span>
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
