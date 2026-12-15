import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Ban, CheckCheck, MapPin, RotateCcw } from 'lucide-react';
import { cancelSession, getSessionDetail, isAttendanceComplete, restoreSession, saveAttendance } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { cn } from '@/lib/cn';
import { formatDateTime, formatLongDate, formatTimeRange, pluralise } from '@/lib/format';
import { ATTENDANCE_ORDER, attendanceStatusMeta, sessionStatusMeta } from '@/lib/status';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, StatusDot } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { SearchInput } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { CancelSessionDialog } from './CancelSessionDialog';
import type { AttendanceStatus } from '@/types/domain';

const selectedButtonStyles: Record<AttendanceStatus, string> = {
  present: 'border-success/50 bg-success-subtle text-success-ink font-medium',
  late: 'border-warning/50 bg-warning-subtle text-warning-ink font-medium',
  absent: 'border-error/50 bg-error-subtle text-error-ink font-medium',
  excused: 'border-line bg-fill text-ink font-medium',
};

export function AttendanceSheet({
  sessionId,
  actorName,
  onSessionUpdated,
  onDirtyChange,
}: {
  sessionId: string;
  actorName: string;
  onSessionUpdated: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const { status, data: detail, error, reload, mutate } = useResource(`session:${sessionId}`, (signal) =>
    getSessionDetail(sessionId, signal),
  );

  const [draft, setDraft] = useState<Record<string, AttendanceStatus> | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const isDirty = draft !== null;

  useEffect(() => {
    onDirtyChange(isDirty);
    return () => onDirtyChange(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  if (status === 'loading') {
    return (
      <Panel>
        <div className="border-b border-line-subtle px-5 py-4">
          <p className="text-heading text-ink">Loading session register…</p>
        </div>
        <SkeletonRows rows={8} label="Loading session roster" />
      </Panel>
    );
  }

  if (status === 'error') {
    return (
      <Panel>
        <ErrorState title="Could not load session register" error={error} onRetry={reload} />
      </Panel>
    );
  }

  if (!detail) {
    return (
      <Panel>
        <EmptyState title="Session not found" description="Select a session from the list to view or mark attendance." />
      </Panel>
    );
  }

  const activeMap = draft ?? detail.attendance;
  const counts = { present: 0, late: 0, absent: 0, excused: 0, unmarked: 0 };
  for (const player of detail.roster) {
    const st = activeMap[player.id];
    if (st) counts[st]++;
    else counts.unmarked++;
  }
  const markedTotal = detail.roster.length - counts.unmarked;
  const complete = detail.status !== 'cancelled' && detail.roster.length > 0 && markedTotal === detail.roster.length;

  const searchLower = rosterSearch.trim().toLowerCase();
  const visibleRoster = searchLower
    ? detail.roster.filter((p) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(searchLower))
    : detail.roster;

  function setPlayerStatus(playerId: string, nextStatus: AttendanceStatus) {
    if (!detail || detail.status === 'cancelled') return;
    const base = draft ?? detail.attendance;
    setDraft({ ...base, [playerId]: nextStatus });
    if (saveError) setSaveError(null);
  }

  function markUnmarkedPresent() {
    if (!detail || detail.status === 'cancelled') return;
    const base = { ...(draft ?? detail.attendance) };
    let changed = false;
    for (const p of detail.roster) {
      if (!base[p.id]) {
        base[p.id] = 'present';
        changed = true;
      }
    }
    if (changed) {
      setDraft(base);
      if (saveError) setSaveError(null);
    }
  }

  async function handleSave() {
    if (!detail) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await saveAttendance(detail.id, activeMap, actorName);
      mutate(updated);
      setDraft(null);
      onSessionUpdated();
      toast.success('Attendance saved', `${updated.squadName} · ${updated.markedCount} of ${updated.rosterCount} marked.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save attendance. Try again.';
      setSaveError(message);
      toast.error('Save failed', message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelSession(reason: string) {
    if (!detail) return;
    setCancelling(true);
    try {
      await cancelSession(detail.id, reason, actorName);
      const refreshed = await getSessionDetail(detail.id);
      if (refreshed) mutate(refreshed);
      setDraft(null);
      setCancelOpen(false);
      onSessionUpdated();
      toast.notify({ tone: 'info', title: 'Session cancelled', description: `${detail.squadName} · ${reason}` });
    } catch (err) {
      toast.error('Could not cancel session', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setCancelling(false);
    }
  }

  async function handleRestoreSession() {
    if (!detail) return;
    setRestoring(true);
    try {
      await restoreSession(detail.id);
      const refreshed = await getSessionDetail(detail.id);
      if (refreshed) mutate(refreshed);
      onSessionUpdated();
      toast.success('Session restored', `${detail.squadName} is active again.`);
    } catch (err) {
      toast.error('Could not restore session', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setRestoring(false);
    }
  }

  const headerBadge =
    detail.status === 'cancelled'
      ? sessionStatusMeta.cancelled
      : isAttendanceComplete({ ...detail, markedCount: markedTotal })
        ? sessionStatusMeta.completed
        : markedTotal > 0
          ? { label: 'In progress', tone: 'warning' as const }
          : { label: 'Not started', tone: 'neutral' as const };

  return (
    <Panel>
      {/* Header */}
      <div className="border-b border-line-subtle px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-heading text-ink">{detail.squadName}</h2>
              <Badge tone={headerBadge.tone}>{headerBadge.label}</Badge>
            </div>
            <p className="mt-1 text-table text-ink-secondary">
              {formatLongDate(detail.date)} ·{' '}
              <span className="tabular">{formatTimeRange(detail.startTime, detail.endTime)}</span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-secondary">
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                {detail.locationName} ({detail.batchName})
              </span>
              <span>Coach {detail.coachName}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {detail.status === 'cancelled' ? (
              <Button
                size="sm"
                loading={restoring}
                icon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                onClick={handleRestoreSession}
              >
                {restoring ? 'Restoring…' : 'Restore session'}
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  icon={<Ban className="size-3.5" aria-hidden="true" />}
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel session
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={saving}
                  disabled={detail.roster.length === 0 || (!isDirty && markedTotal === 0)}
                  onClick={handleSave}
                >
                  {saving ? 'Saving…' : 'Save attendance'}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Cancelled state */}
      {detail.status === 'cancelled' ? (
        <div className="p-5">
          <div role="status" className="rounded-control border border-error/30 bg-error-subtle p-4">
            <p className="text-table font-medium text-error-ink">This session was cancelled</p>
            <p className="mt-1 text-table text-ink">
              Reason: {detail.cancellationReason ?? 'No reason recorded.'}
            </p>
            <p className="mt-2 text-meta text-ink-secondary">
              Attendance marking is disabled while cancelled. Restore the session if it goes ahead.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Attendance completion & summary */}
          <div className="border-b border-line-subtle bg-surface-muted px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="tabular text-label text-ink">
                {markedTotal} of {pluralise(detail.roster.length, 'player')} marked
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-ink-secondary">
                {ATTENDANCE_ORDER.map((st) => (
                  <span key={st} className="inline-flex items-center gap-1.5">
                    <StatusDot tone={attendanceStatusMeta[st].tone} />
                    <span className="tabular">
                      {counts[st]} {attendanceStatusMeta[st].label}
                    </span>
                  </span>
                ))}
                {counts.unmarked > 0 && (
                  <span className="tabular text-ink-secondary">{counts.unmarked} Unmarked</span>
                )}
              </div>
            </div>
            <ProgressBar
              value={markedTotal}
              max={detail.roster.length}
              label="Session attendance completion"
              tone={complete ? 'success' : 'accent'}
              className="mt-2.5"
            />
          </div>

          {/* Quick tools */}
          <div className="flex flex-col gap-2.5 border-b border-line-subtle px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <SearchInput
              label="Filter players in this session"
              placeholder="Find player in roster…"
              value={rosterSearch}
              onValueChange={setRosterSearch}
              className="sm:w-64"
            />
            <Button
              size="sm"
              disabled={counts.unmarked === 0 || saving}
              icon={<CheckCheck className="size-4" aria-hidden="true" />}
              onClick={markUnmarkedPresent}
            >
              Mark unmarked present ({counts.unmarked})
            </Button>
          </div>

          {saveError && (
            <div role="alert" className="mx-4 mt-3 rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink sm:mx-5">
              {saveError}
            </div>
          )}

          {/* Roster rows */}
          {detail.roster.length === 0 ? (
            <EmptyState title="No active players in this squad" description="Players added to this squad will appear here for roll call." />
          ) : visibleRoster.length === 0 ? (
            <EmptyState
              title="No matching players in this session"
              description={`No player named "${rosterSearch.trim()}" is on this squad’s roll.`}
              action={<Button onClick={() => setRosterSearch('')}>Show all {detail.roster.length} players</Button>}
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {visibleRoster.map((player) => {
                const fullName = `${player.firstName} ${player.lastName}`;
                const selected = activeMap[player.id];
                return (
                  <li
                    key={player.id}
                    className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={fullName} src={player.photoUrl} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/players/${player.id}`}
                            className="truncate text-table font-medium text-ink hover:text-accent-ink hover:underline"
                          >
                            {fullName}
                          </Link>
                          {player.status === 'trial' && <Badge tone="accent">Trial</Badge>}
                        </div>
                        <p className="text-meta text-ink-secondary">{player.guardian.name}</p>
                      </div>
                    </div>

                    <div
                      role="group"
                      aria-label={`Attendance status for ${fullName}`}
                      className="grid grid-cols-4 gap-1.5 sm:flex sm:shrink-0 sm:items-center"
                    >
                      {ATTENDANCE_ORDER.map((st) => {
                        const meta = attendanceStatusMeta[st];
                        const isPressed = selected === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            aria-pressed={isPressed}
                            aria-label={`Mark ${fullName} as ${meta.label}`}
                            onClick={() => setPlayerStatus(player.id, st)}
                            className={cn(
                              'inline-flex h-9 items-center justify-center rounded-control border px-2.5 text-meta transition-colors duration-100 sm:min-w-[4.5rem]',
                              isPressed
                                ? selectedButtonStyles[st]
                                : 'border-line-subtle bg-surface text-ink-secondary hover:bg-fill hover:text-ink',
                            )}
                          >
                            <span className="sm:hidden" aria-hidden="true">
                              {meta.short}
                            </span>
                            <span className="sr-only sm:not-sr-only">{meta.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Save footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-surface border-t border-line-subtle bg-surface-muted px-4 py-3 sm:px-5">
            <p className="text-meta text-ink-secondary">
              {isDirty
                ? 'Unsaved attendance changes'
                : detail.attendanceSavedAt
                  ? `Last saved ${formatDateTime(detail.attendanceSavedAt)}`
                  : 'Select statuses above and save roll call'}
            </p>
            <div className="flex items-center gap-2">
              {isDirty && (
                <Button size="sm" disabled={saving} onClick={() => setDraft(null)}>
                  Reset
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                loading={saving}
                disabled={detail.roster.length === 0 || (!isDirty && markedTotal === 0)}
                onClick={handleSave}
              >
                {saving ? 'Saving…' : 'Save attendance'}
              </Button>
            </div>
          </div>
        </>
      )}

      <CancelSessionDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        squadName={detail.squadName}
        pending={cancelling}
        onConfirm={handleCancelSession}
      />
    </Panel>
  );
}
