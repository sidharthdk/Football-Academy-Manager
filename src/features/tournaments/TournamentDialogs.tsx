import { useState, type FormEvent } from 'react';
import { ApiError, createTournament, createTournamentMatch } from '@/data/api';
import { isValidIndianMobile, todayISO } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { Squad, Tournament } from '@/types/domain';

const ENTRY_STATUS_OPTIONS: SelectOption[] = [
  { value: 'registration-open', label: 'Registration open' },
  { value: 'pending-confirmation', label: 'Awaiting confirmation' },
  { value: 'confirmed', label: 'Entry confirmed' },
];

export function AddTournamentDialog({
  open,
  onOpenChange,
  squads,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  squads: Squad[];
  onCreated: (id: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [venue, setVenue] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [reportingTime, setReportingTime] = useState('07:15');
  const [kitRequirements, setKitRequirements] = useState('Home navy jersey, white shorts, shin guards, water bottle');
  const [organizerName, setOrganizerName] = useState('');
  const [organizerPhone, setOrganizerPhone] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [entryStatus, setEntryStatus] = useState<Tournament['entryStatus']>('registration-open');
  const [selectedSquads, setSelectedSquads] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function toggleSquad(id: string) {
    setSelectedSquads((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 3 || venue.trim().length < 3 || selectedSquads.length === 0) {
      setSubmitError('Enter tournament name, venue and select at least one squad.');
      return;
    }
    if (endDate < startDate) {
      setSubmitError('End date must be on or after start date.');
      return;
    }
    if (organizerPhone.trim() && !isValidIndianMobile(organizerPhone.trim())) {
      setSubmitError('Enter a valid 10-digit organizer mobile number.');
      return;
    }
    if (emergencyPhone.trim() && !isValidIndianMobile(emergencyPhone.trim())) {
      setSubmitError('Enter a valid 10-digit emergency mobile number.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await createTournament({
        name: name.trim(),
        startDate,
        endDate,
        venue: venue.trim(),
        venueAddress: venueAddress.trim() || undefined,
        defaultReportingTime: reportingTime || undefined,
        kitRequirements: kitRequirements.trim() || undefined,
        organizerName: organizerName.trim() || undefined,
        organizerPhone: organizerPhone.trim() || undefined,
        emergencyContactPhone: emergencyPhone.trim() || undefined,
        entryStatus,
        squadIds: selectedSquads,
      });
      toast.success('Tournament created', created.name);
      onOpenChange(false);
      onCreated(created.id);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Could not create tournament.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title="Create tournament"
      description="Includes reporting times, kit requirements, venue details and contact numbers."
      size="lg"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="add-tournament-form" variant="primary" loading={submitting}>
            {submitting ? 'Creating…' : 'Create tournament'}
          </Button>
        </>
      }
    >
      <form id="add-tournament-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <TextField label="Tournament name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chennai Youth Cup" />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Start date" name="startDate" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <TextField label="End date" name="endDate" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <TextField label="Default reporting time" name="reportingTime" type="time" value={reportingTime} onChange={(e) => setReportingTime(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Venue name" name="venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Jawaharlal Nehru Stadium" />
          <Select label="Entry status" name="entryStatus" value={entryStatus} onValueChange={(v) => setEntryStatus(v as Tournament['entryStatus'])} options={ENTRY_STATUS_OPTIONS} />
        </div>
        <TextField label="Venue address" optional name="venueAddress" value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} />
        <TextField label="Kit & equipment requirements" optional name="kitRequirements" value={kitRequirements} onChange={(e) => setKitRequirements(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Organizer contact" optional name="organizerName" value={organizerName} onChange={(e) => setOrganizerName(e.target.value)} />
          <TextField label="Organizer phone" optional name="organizerPhone" type="tel" value={organizerPhone} onChange={(e) => setOrganizerPhone(e.target.value)} />
          <TextField label="Academy emergency phone" optional name="emergencyPhone" type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} />
        </div>
        <fieldset className="border-t border-line-subtle pt-4">
          <legend className="mb-2 text-label text-ink">Participating squads</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {squads.map((sq) => (
              <label key={sq.id} className="flex cursor-pointer items-center gap-2 rounded-control border border-line-subtle px-3 py-2 text-meta hover:bg-surface-muted">
                <input type="checkbox" checked={selectedSquads.includes(sq.id)} onChange={() => toggleSquad(sq.id)} className="size-4 accent-accent" />
                <span className="truncate text-ink">{sq.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}

export function AddMatchDialog({
  open,
  onOpenChange,
  tournamentId,
  defaultDate,
  defaultReportingTime,
  squads,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tournamentId: string;
  defaultDate: string;
  defaultReportingTime?: string;
  squads: Array<{ squadId: string; squadName: string }>;
  onAdded: () => void;
}) {
  const toast = useToast();
  const [squadId, setSquadId] = useState(squads[0]?.squadId ?? '');
  const [matchDate, setMatchDate] = useState(defaultDate);
  const [reportingTime, setReportingTime] = useState(defaultReportingTime ?? '07:15');
  const [kickoffTime, setKickoffTime] = useState('08:00');
  const [opponentName, setOpponentName] = useState('');
  const [pitchName, setPitchName] = useState('');
  const [matchFormat, setMatchFormat] = useState('9v9');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!squadId || opponentName.trim().length < 2 || kickoffTime < reportingTime) {
      setSubmitError('Enter squad, opponent name, and ensure kickoff is on or after reporting time.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const m = await createTournamentMatch(tournamentId, {
        squadId,
        matchDate,
        reportingTime,
        kickoffTime,
        opponentName: opponentName.trim(),
        pitchName: pitchName.trim() || undefined,
        matchFormat: matchFormat.trim() || undefined,
      });
      toast.success('Match scheduled', `${m.squadName} vs ${m.opponentName}`);
      onOpenChange(false);
      onAdded();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not schedule match.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title="Schedule tournament match"
      size="sm"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="add-match-form" variant="primary" loading={submitting}>
            {submitting ? 'Adding…' : 'Add match'}
          </Button>
        </>
      }
    >
      <form id="add-match-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <Select
          label="Squad"
          name="squadId"
          value={squadId}
          onValueChange={setSquadId}
          options={squads.map((s) => ({ value: s.squadId, label: s.squadName }))}
        />
        <TextField label="Opponent" name="opponentName" value={opponentName} onChange={(e) => setOpponentName(e.target.value)} placeholder="e.g. FC Madras U14" />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Match date" name="matchDate" type="date" value={matchDate} onChange={(e) => setMatchDate(e.target.value)} />
          <TextField label="Reporting time" name="reportingTime" type="time" value={reportingTime} onChange={(e) => setReportingTime(e.target.value)} />
          <TextField label="Kickoff time" name="kickoffTime" type="time" value={kickoffTime} onChange={(e) => setKickoffTime(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Pitch" optional name="pitchName" value={pitchName} onChange={(e) => setPitchName(e.target.value)} placeholder="e.g. Pitch A" />
          <TextField label="Format" optional name="matchFormat" value={matchFormat} onChange={(e) => setMatchFormat(e.target.value)} placeholder="e.g. 9v9 / 11v11" />
        </div>
      </form>
    </Dialog>
  );
}
