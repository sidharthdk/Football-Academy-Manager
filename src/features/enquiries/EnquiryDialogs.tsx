import { useState, type FormEvent } from 'react';
import { ApiError, convertEnquiry, createEnquiry, createTrial } from '@/data/api';
import { addDays, isValidEmail, isValidIndianMobile, todayISO } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { AgeGroup, Batch, Enquiry, EnquirySource, Guardian, Location, Squad } from '@/types/domain';

const AGE_OPTIONS: SelectOption[] = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18'].map((a) => ({ value: a, label: a }));
const SOURCE_OPTIONS: SelectOption[] = ['Website', 'Walk-in', 'Referral', 'Instagram', 'Phone'].map((s) => ({
  value: s,
  label: s,
}));
const RELATION_OPTIONS: SelectOption[] = [
  { value: 'Father', label: 'Father' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Guardian', label: 'Guardian' },
];

export function AddEnquiryDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [childName, setChildName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('U12');
  const [source, setSource] = useState<EnquirySource>('Walk-in');
  const [followUpDue, setFollowUpDue] = useState(addDays(todayISO(), 1));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  function reset() {
    setChildName('');
    setGuardianName('');
    setPhone('');
    setEmail('');
    setAgeGroup('U12');
    setSource('Walk-in');
    setFollowUpDue(addDays(todayISO(), 1));
    setNotes('');
    setErrors({});
    setSubmitError(null);
  }

  function handleClose(next: boolean) {
    if (submitting) return;
    if (!next) reset();
    onOpenChange(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (childName.trim().length < 2) nextErr.childName = 'Enter the child’s full name.';
    if (guardianName.trim().length < 2) nextErr.guardianName = 'Enter parent or guardian name.';
    if (!isValidIndianMobile(phone.trim())) nextErr.phone = 'Enter a valid 10-digit Indian mobile number.';
    if (email.trim() && !isValidEmail(email.trim())) nextErr.email = 'Enter a valid email or leave blank.';
    if (!followUpDue) nextErr.followUpDue = 'Choose a follow-up due date.';
    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await createEnquiry({
        childName: childName.trim(),
        guardianName: guardianName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        ageGroup,
        source,
        followUpDue,
        notes: notes.trim() || undefined,
      });
      toast.success('Enquiry logged', `${created.childName} added to enquiries.`);
      reset();
      onOpenChange(false);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields);
      setSubmitError(err instanceof Error ? err.message : 'Could not save enquiry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title="Log enquiry"
      description="Capture parent contact details and set a callback due date."
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => handleClose(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="add-enquiry-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving…' : 'Save enquiry'}
          </Button>
        </>
      }
    >
      <form id="add-enquiry-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Child's name"
            name="childName"
            value={childName}
            onChange={(e) => { setChildName(e.target.value); setErrors((p) => ({ ...p, childName: undefined })); }}
            error={errors.childName}
            placeholder="e.g. Aarav Srinivasan"
          />
          <Select
            label="Age group"
            name="ageGroup"
            value={ageGroup}
            onValueChange={(v) => setAgeGroup(v as AgeGroup)}
            options={AGE_OPTIONS}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Parent / guardian name"
            name="guardianName"
            value={guardianName}
            onChange={(e) => { setGuardianName(e.target.value); setErrors((p) => ({ ...p, guardianName: undefined })); }}
            error={errors.guardianName}
            placeholder="e.g. Deepa Srinivasan"
          />
          <TextField
            label="Mobile number"
            name="phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => { setPhone(e.target.value); setErrors((p) => ({ ...p, phone: undefined })); }}
            error={errors.phone}
            placeholder="98401 23456"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            label="Source"
            name="source"
            value={source}
            onValueChange={(v) => setSource(v as EnquirySource)}
            options={SOURCE_OPTIONS}
          />
          <TextField
            label="Follow-up due"
            name="followUpDue"
            type="date"
            value={followUpDue}
            onChange={(e) => setFollowUpDue(e.target.value)}
            error={errors.followUpDue}
          />
          <TextField
            label="Email"
            optional
            name="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
            placeholder="parent@example.com"
          />
        </div>
        <TextField
          label="Notes"
          optional
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Preferred ground or playing experience"
        />
      </form>
    </Dialog>
  );
}

export function BookTrialDialog({
  open,
  onOpenChange,
  enquiry,
  locations,
  squads,
  onBooked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enquiry: Enquiry;
  locations: Location[];
  squads: Squad[];
  onBooked: () => void;
}) {
  const toast = useToast();
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [squadId, setSquadId] = useState(
    squads.find((s) => s.ageGroup === enquiry.ageGroup)?.id ?? 'none',
  );
  const [date, setDate] = useState(addDays(todayISO(), 1));
  const [time, setTime] = useState('17:00');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!locationId || !date || !time) {
      setSubmitError('Choose ground, date and trial time.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const trial = await createTrial({
        enquiryId: enquiry.id,
        locationId,
        squadId: squadId === 'none' ? undefined : squadId,
        date,
        time,
      });
      toast.success('Trial booked', `${trial.childName} scheduled at ${trial.locationName}.`);
      onOpenChange(false);
      onBooked();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not book trial.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title={`Book trial for ${enquiry.childName}`}
      description={`${enquiry.ageGroup} · ${enquiry.guardianName}`}
      size="sm"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="book-trial-form" variant="primary" loading={submitting}>
            {submitting ? 'Booking…' : 'Book trial'}
          </Button>
        </>
      }
    >
      <form id="book-trial-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <Select
          label="Training ground"
          name="locationId"
          value={locationId}
          onValueChange={setLocationId}
          options={locations.map((l) => ({ value: l.id, label: l.name }))}
        />
        <Select
          label="Target squad"
          name="squadId"
          value={squadId}
          onValueChange={setSquadId}
          options={[
            { value: 'none', label: 'Any suitable squad' },
            ...squads.map((s) => ({ value: s.id, label: `${s.name} (${s.ageGroup})` })),
          ]}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Trial date" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <TextField label="Start time" name="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </form>
    </Dialog>
  );
}

export function ConvertEnquiryDialog({
  open,
  onOpenChange,
  enquiry,
  squads,
  batches,
  onConverted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enquiry: Enquiry;
  squads: Squad[];
  batches: Batch[];
  onConverted: (playerId: string) => void;
}) {
  const toast = useToast();
  const parts = enquiry.childName.trim().split(/\s+/);
  const [firstName, setFirstName] = useState(parts[0] ?? '');
  const [lastName, setLastName] = useState(parts.slice(1).join(' ') || '');
  const [dateOfBirth, setDateOfBirth] = useState('2014-06-15');
  const [squadId, setSquadId] = useState(squads.find((s) => s.ageGroup === enquiry.ageGroup)?.id ?? squads[0]?.id ?? '');
  const [batchId, setBatchId] = useState(batches[0]?.id ?? '');
  const [guardianRelation, setGuardianRelation] = useState<Guardian['relation']>('Father');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !dateOfBirth || !squadId || !batchId) {
      setSubmitError('Complete all player enrollment fields.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await convertEnquiry(enquiry.id, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        dateOfBirth,
        squadId,
        batchId,
        guardianRelation,
      });
      toast.success('Enquiry converted', `${res.player.fullName} registered (${res.player.academyCode}).`);
      onOpenChange(false);
      onConverted(res.player.id);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not convert enquiry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title="Convert enquiry to player"
      description={`Creates player profile and links guardian ${enquiry.guardianName}.`}
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="convert-enquiry-form" variant="primary" loading={submitting}>
            {submitting ? 'Creating player…' : 'Create player'}
          </Button>
        </>
      }
    >
      <form id="convert-enquiry-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="First name" name="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          <TextField label="Last name" name="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Date of birth" name="dateOfBirth" type="date" max={todayISO()} value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
          <Select
            label="Guardian relation"
            name="guardianRelation"
            value={guardianRelation}
            onValueChange={(v) => setGuardianRelation(v as Guardian['relation'])}
            options={RELATION_OPTIONS}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Squad"
            name="squadId"
            value={squadId}
            onValueChange={setSquadId}
            options={squads.map((s) => ({ value: s.id, label: `${s.name} (${s.ageGroup})` }))}
          />
          <Select
            label="Training batch"
            name="batchId"
            value={batchId}
            onValueChange={setBatchId}
            options={batches.map((b) => ({ value: b.id, label: b.name }))}
          />
        </div>
      </form>
    </Dialog>
  );
}
