import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, listSessions } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { addDays, formatLongDate, isValidISODate, todayISO } from '@/lib/format';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { controlClasses } from '@/components/ui/TextField';
import { AttendanceSheet } from '@/features/attendance/AttendanceSheet';
import { SessionList } from '@/features/attendance/SessionList';
import { cn } from '@/lib/cn';

type PendingAction =
  | { type: 'date'; date: string }
  | { type: 'session'; sessionId: string };

export function AttendancePage() {
  const { user, role } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sheetDirty, setSheetDirty] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingAction | null>(null);

  const today = todayISO();
  const rawDate = searchParams.get('date') ?? '';
  const date = isValidISODate(rawDate) ? rawDate : today;
  const locationFilter = searchParams.get('location') ?? 'all';
  const batchFilter = searchParams.get('batch') ?? 'all';
  const requestedSessionId = searchParams.get('session');

  const refRes = useResource(`reference:${user.id}`, (signal) => getReferenceData(signal));
  const sessionsRes = useResource(
    `sessions:${user.id}:${date}:${locationFilter}:${batchFilter}`,
    (signal) =>
      listSessions(
        {
          date,
          locationId: locationFilter === 'all' ? undefined : locationFilter,
          batchId: batchFilter === 'all' ? undefined : batchFilter,
        },
        signal,
      ),
  );

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  }

  function navigateWithGuard(action: PendingAction) {
    if (sheetDirty) {
      setPendingNav(action);
      return;
    }
    if (action.type === 'date') {
      updateParams({ date: action.date === today ? null : action.date, session: null });
    } else {
      updateParams({ session: action.sessionId });
    }
  }

  function confirmDiscard() {
    if (!pendingNav) return;
    const action = pendingNav;
    setPendingNav(null);
    setSheetDirty(false);
    if (action.type === 'date') {
      updateParams({ date: action.date === today ? null : action.date, session: null });
    } else {
      updateParams({ session: action.sessionId });
    }
  }

  const allSessions = sessionsRes.data ?? [];
  const filteredSessions = allSessions.filter((s) => {
    if (locationFilter !== 'all' && s.locationId !== locationFilter) return false;
    if (batchFilter !== 'all' && s.batchId !== batchFilter) return false;
    return true;
  });

  const selectedSessionId =
    requestedSessionId && filteredSessions.some((s) => s.id === requestedSessionId)
      ? requestedSessionId
      : (filteredSessions[0]?.id ?? null);

  const locations = refRes.data?.locations ?? [];
  const batches = (refRes.data?.batches ?? []).filter(
    (b) => locationFilter === 'all' || b.locationId === locationFilter,
  );

  const locationOptions: SelectOption[] = [
    { value: 'all', label: 'All grounds' },
    ...locations.map((l) => ({ value: l.id, label: l.name })),
  ];
  const batchOptions: SelectOption[] = [
    { value: 'all', label: 'All batches' },
    ...batches.map((b) => ({ value: b.id, label: b.name })),
  ];

  const hasFilters = locationFilter !== 'all' || batchFilter !== 'all';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance & Sessions"
        description={`${formatLongDate(date)}${role === 'coach' ? ' · Showing your assigned squads' : ''}`}
      />

      {/* Schedule controls */}
      <Panel bodyClassName="p-4 sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={(e) => e.preventDefault()} className="flex flex-wrap items-center gap-2">
            <IconButton
              label="Previous day"
              icon={<ChevronLeft className="size-4" aria-hidden="true" />}
              onClick={() => navigateWithGuard({ type: 'date', date: addDays(date, -1) })}
              className="border border-line"
            />
            <div>
              <label htmlFor="attendance-date-input" className="sr-only">
                Session date
              </label>
              <input
                id="attendance-date-input"
                type="date"
                value={date}
                onChange={(e) => {
                  if (isValidISODate(e.target.value)) {
                    navigateWithGuard({ type: 'date', date: e.target.value });
                  }
                }}
                className={cn(controlClasses, 'h-10 w-auto border-line px-3 text-body sm:h-9 sm:text-table')}
              />
            </div>
            <IconButton
              label="Next day"
              icon={<ChevronRight className="size-4" aria-hidden="true" />}
              onClick={() => navigateWithGuard({ type: 'date', date: addDays(date, 1) })}
              className="border border-line"
            />
            {date !== today && (
              <Button size="sm" onClick={() => navigateWithGuard({ type: 'date', date: today })}>
                Today
              </Button>
            )}
          </form>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Select
              label="Filter by training ground"
              hideLabel
              inlineLabel="Ground"
              width="auto"
              value={locationFilter}
              onValueChange={(nextLoc) => {
                updateParams({ location: nextLoc, batch: null, session: null });
              }}
              options={locationOptions}
            />
            <Select
              label="Filter by batch"
              hideLabel
              inlineLabel="Batch"
              width="auto"
              value={batchFilter}
              onValueChange={(nextBatch) => updateParams({ batch: nextBatch, session: null })}
              options={batchOptions}
            />
          </div>
        </div>
      </Panel>

      {/* Master-detail split */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SessionList
            sessions={filteredSessions}
            status={sessionsRes.status}
            error={sessionsRes.error}
            selectedId={selectedSessionId}
            onSelect={(id) => {
              if (id !== selectedSessionId) navigateWithGuard({ type: 'session', sessionId: id });
            }}
            onRetry={sessionsRes.reload}
            onResetDate={() => navigateWithGuard({ type: 'date', date: today })}
            onClearFilters={() => updateParams({ location: null, batch: null })}
            hasFilters={hasFilters}
          />
        </div>

        <div className="lg:col-span-7">
          {selectedSessionId ? (
            <AttendanceSheet
              key={selectedSessionId}
              sessionId={selectedSessionId}
              onSessionUpdated={sessionsRes.reload}
              onDirtyChange={setSheetDirty}
            />
          ) : (
            <Panel bodyClassName="p-8 text-center">
              <p className="text-body font-medium text-ink">No session selected</p>
              <p className="mt-1 text-table text-ink-secondary">
                Choose a date or clear filters to open a squad register.
              </p>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingNav !== null}
        onOpenChange={(open) => !open && setPendingNav(null)}
        title="Discard unsaved attendance?"
        description="You have marked players in this session without saving. Switching now will discard those unsaved changes."
        confirmLabel="Discard changes"
        cancelLabel="Stay here"
        tone="danger"
        onConfirm={confirmDiscard}
      />
    </div>
  );
}
