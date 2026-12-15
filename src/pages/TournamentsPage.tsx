import { useState } from 'react';
import { CalendarDays, Clock, MapPin, Phone, Plus, Shirt, Trophy } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, getTournamentDetail, listTournaments, upsertTournamentParticipants } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { cn } from '@/lib/cn';
import { formatPhone, formatShortDate, formatTime, phoneHref } from '@/lib/format';
import { consentStatusMeta, participantAvailabilityMeta, tournamentMatchStatusMeta } from '@/lib/status';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { AddMatchDialog, AddTournamentDialog } from '@/features/tournaments/TournamentDialogs';
import type { ParticipantAvailability, Tournament } from '@/types/domain';

const entryMeta: Record<Tournament['entryStatus'], { label: string; tone: Tone }> = {
  confirmed: { label: 'Entry confirmed', tone: 'success' },
  'pending-confirmation': { label: 'Awaiting confirmation', tone: 'warning' },
  'registration-open': { label: 'Registration open', tone: 'accent' },
};

export function TournamentsPage() {
  const { user, role } = useSession();
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addTournamentOpen, setAddTournamentOpen] = useState(false);
  const [addMatchOpen, setAddMatchOpen] = useState(false);
  const [savingSquadId, setSavingSquadId] = useState<string | null>(null);

  const listRes = useResource(`tournaments:${user.id}`, (signal) => listTournaments(true, signal));
  const refRes = useResource(role === 'admin' ? `reference:${user.id}` : 'reference:none', (signal) =>
    role === 'admin' ? getReferenceData(signal) : Promise.resolve(null),
  );

  const tournaments = listRes.data ?? [];
  const activeId = selectedId && tournaments.some((t) => t.id === selectedId) ? selectedId : (tournaments[0]?.id ?? null);

  const detailRes = useResource(
    activeId ? `tournament-detail:${user.id}:${activeId}` : 'tournament-detail:none',
    (signal) => (activeId ? getTournamentDetail(activeId, signal) : Promise.resolve(null)),
  );

  async function handleUpdateParticipant(
    squadId: string,
    studentId: string,
    availability: ParticipantAvailability,
    kitConfirmed: boolean,
  ) {
    if (!activeId) return;
    setSavingSquadId(studentId);
    try {
      const updated = await upsertTournamentParticipants(activeId, {
        squadId,
        entries: [{ studentId, availability, kitConfirmed }],
      });
      detailRes.mutate(updated);
      toast.success('Roster updated', 'Saved matchday availability and kit readiness.');
    } catch (err) {
      toast.error('Could not update roster', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSavingSquadId(null);
    }
  }

  const detail = detailRes.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tournaments"
        description="Match schedules, reporting times, kit guidelines, contacts and matchday squads."
        actions={
          role === 'admin' && (
            <Button
              variant="primary"
              icon={<Plus className="size-4" aria-hidden="true" />}
              onClick={() => setAddTournamentOpen(true)}
              disabled={!refRes.data}
            >
              Create tournament
            </Button>
          )
        }
      />

      {listRes.status === 'loading' ? (
        <Panel><SkeletonRows rows={4} label="Loading tournaments" /></Panel>
      ) : listRes.status === 'error' ? (
        <Panel><ErrorState title="Could not load tournaments" error={listRes.error} onRetry={listRes.reload} /></Panel>
      ) : tournaments.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Trophy className="size-5" />}
            title="No tournaments scheduled"
            description={role === 'admin' ? 'Create a tournament to manage reporting schedules and squad availability.' : 'No tournaments involve your assigned squads yet.'}
            action={role === 'admin' && refRes.data && <Button variant="primary" onClick={() => setAddTournamentOpen(true)}>Create tournament</Button>}
          />
        </Panel>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <Panel className="min-w-0 lg:col-span-4" title="Fixtures & cups" titleId="tournaments-list-heading">
            <ul className="divide-y divide-line-subtle">
              {tournaments.map((t) => {
                const isSelected = t.id === activeId;
                const st = entryMeta[t.entryStatus];
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={cn(
                        'w-full px-4 py-3.5 text-left transition-colors duration-150 hover:bg-surface-muted',
                        isSelected && 'bg-accent-subtle/60',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-table font-medium text-ink">{t.name}</span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <p className="tabular mt-1 text-meta text-ink-secondary">
                        {formatShortDate(t.startDate)}
                        {t.endDate !== t.startDate ? ` – ${formatShortDate(t.endDate)}` : ''} · {t.venue}
                      </p>
                      <p className="mt-1 text-meta text-ink-secondary">{t.squadNames.join(', ')}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <div className="min-w-0 space-y-6 lg:col-span-8">
            {detailRes.status === 'loading' ? (
              <Panel><SkeletonRows rows={6} label="Loading tournament details" /></Panel>
            ) : detailRes.status === 'error' ? (
              <Panel><ErrorState title="Could not load tournament details" error={detailRes.error} onRetry={detailRes.reload} /></Panel>
            ) : detail ? (
              <>
                <Panel bodyClassName="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-heading text-ink">{detail.tournament.name}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-ink-secondary">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="size-3.5" aria-hidden="true" />
                          {formatShortDate(detail.tournament.startDate)}
                          {detail.tournament.endDate !== detail.tournament.startDate ? ` – ${formatShortDate(detail.tournament.endDate)}` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3.5" aria-hidden="true" />
                          {detail.tournament.venue}
                        </span>
                        {detail.tournament.defaultReportingTime && (
                          <span className="tabular inline-flex items-center gap-1">
                            <Clock className="size-3.5" aria-hidden="true" />
                            Report {formatTime(detail.tournament.defaultReportingTime)}
                          </span>
                        )}
                      </div>
                    </div>
                    <Badge tone={entryMeta[detail.tournament.entryStatus].tone}>
                      {entryMeta[detail.tournament.entryStatus].label}
                    </Badge>
                  </div>

                  <dl className="grid gap-3 border-t border-line-subtle pt-4 text-table sm:grid-cols-2">
                    {detail.tournament.venueAddress && (
                      <div>
                        <dt className="text-meta text-ink-secondary">Address</dt>
                        <dd className="mt-0.5 text-ink">{detail.tournament.venueAddress}</dd>
                      </div>
                    )}
                    {detail.tournament.kitRequirements && (
                      <div>
                        <dt className="inline-flex items-center gap-1 text-meta text-ink-secondary">
                          <Shirt className="size-3.5" aria-hidden="true" />
                          Kit requirements
                        </dt>
                        <dd className="mt-0.5 text-ink">{detail.tournament.kitRequirements}</dd>
                      </div>
                    )}
                    {(detail.tournament.organizerName || detail.tournament.organizerPhone) && (
                      <div>
                        <dt className="text-meta text-ink-secondary">Organizer contact</dt>
                        <dd className="mt-0.5 text-ink">
                          {detail.tournament.organizerName ?? 'Tournament desk'}
                          {detail.tournament.organizerPhone && (
                            <a href={phoneHref(detail.tournament.organizerPhone)} className="tabular ml-2 inline-flex items-center gap-1 text-accent-ink hover:underline">
                              <Phone className="size-3" aria-hidden="true" />
                              {formatPhone(detail.tournament.organizerPhone)}
                            </a>
                          )}
                        </dd>
                      </div>
                    )}
                    {(detail.tournament.coordinatorName || detail.tournament.emergencyContactPhone) && (
                      <div>
                        <dt className="text-meta text-ink-secondary">Academy coordinator & emergency</dt>
                        <dd className="mt-0.5 text-ink">
                          {detail.tournament.coordinatorName ?? 'Staff coordinator'}
                          {detail.tournament.emergencyContactPhone && (
                            <a href={phoneHref(detail.tournament.emergencyContactPhone)} className="tabular ml-2 inline-flex items-center gap-1 text-accent-ink hover:underline">
                              <Phone className="size-3" aria-hidden="true" />
                              {formatPhone(detail.tournament.emergencyContactPhone)}
                            </a>
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>
                </Panel>

                {/* Match Schedule */}
                <Panel
                  title="Match schedule"
                  titleId="tournament-matches-heading"
                  description="Reporting times, kickoff slots and pitches"
                  action={
                    role === 'admin' && (
                      <Button size="sm" icon={<Plus className="size-3.5" aria-hidden="true" />} onClick={() => setAddMatchOpen(true)}>
                        Add match
                      </Button>
                    )
                  }
                >
                  {detail.matches.length === 0 ? (
                    <EmptyState title="No matches scheduled yet" description="Add fixtures once matchday slots are confirmed." />
                  ) : (
                    <Table caption="Tournament match schedule">
                      <THead>
                        <TR>
                          <TH>Squad & opponent</TH>
                          <TH>Date</TH>
                          <TH>Report / Kickoff</TH>
                          <TH>Pitch / Format</TH>
                          <TH>Status</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {detail.matches.map((m) => (
                          <TR key={m.id}>
                            <TD>
                              <p className="font-medium text-ink">{m.squadName} vs {m.opponentName}</p>
                              {m.resultSummary && <p className="text-meta text-ink-secondary">{m.resultSummary}</p>}
                            </TD>
                            <TD className="tabular text-table text-ink">{formatShortDate(m.matchDate)}</TD>
                            <TD className="tabular text-table text-ink">
                              {formatTime(m.reportingTime)} / {formatTime(m.kickoffTime)}
                            </TD>
                            <TD className="text-meta text-ink-secondary">
                              {[m.pitchName, m.matchFormat].filter(Boolean).join(' · ') || '—'}
                            </TD>
                            <TD>
                              <Badge tone={tournamentMatchStatusMeta[m.status].tone}>
                                {tournamentMatchStatusMeta[m.status].label}
                              </Badge>
                            </TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  )}
                </Panel>

                {/* Matchday Roster & Travel Consent Readiness */}
                <Panel
                  title="Matchday squad & travel consent"
                  titleId="tournament-roster-heading"
                  description="Track player availability, kit readiness and signed travel consents"
                >
                  {detail.participants.length === 0 ? (
                    <EmptyState title="No players in participating squads" />
                  ) : (
                    <ul className="divide-y divide-line-subtle">
                      {detail.participants.map((p) => {
                        const availMeta = participantAvailabilityMeta[p.availability];
                        const consentMeta = p.travelConsentStatus ? consentStatusMeta[p.travelConsentStatus] : null;
                        const isBusy = savingSquadId === p.studentId;
                        return (
                          <li key={p.studentId} className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-table font-medium text-ink">{p.playerName}</span>
                                <span className="text-meta text-ink-secondary">{p.squadName}</span>
                                <Badge tone={availMeta.tone}>{availMeta.label}</Badge>
                                {consentMeta ? (
                                  <Badge tone={consentMeta.tone}>Travel: {consentMeta.label}</Badge>
                                ) : (
                                  <Badge tone="neutral" dot={false}>No travel consent</Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(['confirmed', 'declined', 'invited'] as const).map((nextAvail) => (
                                <Button
                                  key={nextAvail}
                                  size="sm"
                                  disabled={isBusy || p.availability === nextAvail}
                                  onClick={() => void handleUpdateParticipant(p.squadId, p.studentId, nextAvail, p.kitConfirmed)}
                                >
                                  {nextAvail === 'confirmed' ? 'Confirm' : nextAvail === 'declined' ? 'Decline' : 'Reset'}
                                </Button>
                              ))}
                              <Button
                                size="sm"
                                variant={p.kitConfirmed ? 'primary' : 'secondary'}
                                disabled={isBusy}
                                onClick={() => void handleUpdateParticipant(p.squadId, p.studentId, p.availability, !p.kitConfirmed)}
                              >
                                {p.kitConfirmed ? 'Kit ready' : 'Mark kit ready'}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
              </>
            ) : null}
          </div>
        </div>
      )}

      {role === 'admin' && refRes.data && (
        <AddTournamentDialog
          open={addTournamentOpen}
          onOpenChange={setAddTournamentOpen}
          squads={refRes.data.squads}
          onCreated={(id) => {
            setSelectedId(id);
            listRes.reload();
          }}
        />
      )}

      {role === 'admin' && detail && (
        <AddMatchDialog
          open={addMatchOpen}
          onOpenChange={setAddMatchOpen}
          tournamentId={detail.tournament.id}
          defaultDate={detail.tournament.startDate}
          defaultReportingTime={detail.tournament.defaultReportingTime}
          squads={detail.squads}
          onAdded={() => detailRes.reload()}
        />
      )}
    </div>
  );
}
