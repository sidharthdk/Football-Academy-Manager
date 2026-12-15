import { useRef, useState, type FormEvent } from 'react';
import { ApiError, createPlayer } from '@/data/api';
import { ageGroupFor, ageOn, isValidEmail, isValidIndianMobile, todayISO } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { Batch, Guardian, Squad } from '@/types/domain';
import type { PlayerListItem } from '@/types/views';

interface FormErrors {
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  squadId?: string;
  batchId?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
}

const RELATION_OPTIONS: SelectOption[] = [
  { value: 'Father', label: 'Father' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Guardian', label: 'Guardian' },
];

export function AddPlayerDialog({
  open,
  onOpenChange,
  squads,
  batches,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  squads: Squad[];
  batches: Batch[];
  onCreated: (player: PlayerListItem) => void;
}) {
  const toast = useToast();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [squadId, setSquadId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [relation, setRelation] = useState<Guardian['relation']>('Father');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');

  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const firstNameRef = useRef<HTMLInputElement>(null);
  const lastNameRef = useRef<HTMLInputElement>(null);
  const dobRef = useRef<HTMLInputElement>(null);
  const guardianNameRef = useRef<HTMLInputElement>(null);
  const guardianPhoneRef = useRef<HTMLInputElement>(null);
  const guardianEmailRef = useRef<HTMLInputElement>(null);

  const derivedAgeGroup = dateOfBirth ? ageGroupFor(dateOfBirth) : null;

  function resetForm() {
    setFirstName('');
    setLastName('');
    setDateOfBirth('');
    setSquadId('');
    setBatchId('');
    setGuardianName('');
    setRelation('Father');
    setGuardianPhone('');
    setGuardianEmail('');
    setErrors({});
    setSubmitError(null);
  }

  function handleClose(next: boolean) {
    if (submitting) return;
    if (!next) resetForm();
    onOpenChange(next);
  }

  function clearError(field: keyof FormErrors) {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    if (submitError) setSubmitError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nextErrors: FormErrors = {};

    if (!firstName.trim()) nextErrors.firstName = 'Enter the player’s first name.';
    if (!lastName.trim()) nextErrors.lastName = 'Enter the player’s last name.';
    if (!dateOfBirth) {
      nextErrors.dateOfBirth = 'Select a date of birth.';
    } else {
      const age = ageOn(dateOfBirth);
      if (age < 4 || age > 19) {
        nextErrors.dateOfBirth = 'Academy players must be between 4 and 19 years old.';
      }
    }
    if (!squadId) nextErrors.squadId = 'Select a squad.';
    if (!batchId) nextErrors.batchId = 'Select a training batch.';
    if (!guardianName.trim()) nextErrors.guardianName = 'Enter a parent or guardian name.';
    if (!guardianPhone.trim()) {
      nextErrors.guardianPhone = 'Enter an Indian mobile number.';
    } else if (!isValidIndianMobile(guardianPhone)) {
      nextErrors.guardianPhone = 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
    }
    if (guardianEmail.trim() && !isValidEmail(guardianEmail.trim())) {
      nextErrors.guardianEmail = 'Enter a valid email address or leave this blank.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.firstName) firstNameRef.current?.focus();
      else if (nextErrors.lastName) lastNameRef.current?.focus();
      else if (nextErrors.dateOfBirth) dobRef.current?.focus();
      else if (nextErrors.guardianName) guardianNameRef.current?.focus();
      else if (nextErrors.guardianPhone) guardianPhoneRef.current?.focus();
      else if (nextErrors.guardianEmail) guardianEmailRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await createPlayer({
        firstName,
        lastName,
        dateOfBirth,
        squadId,
        batchId,
        guardian: {
          name: guardianName,
          relation,
          phone: guardianPhone,
          email: guardianEmail.trim() || undefined,
        },
      });
      toast.success('Player added', `${created.fullName} was added to ${created.squadName} on trial.`);
      resetForm();
      onOpenChange(false);
      onCreated(created);
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors({
          firstName: err.fields.firstName,
          lastName: err.fields.lastName,
          dateOfBirth: err.fields.dateOfBirth,
          squadId: err.fields.squadId,
          batchId: err.fields.batchId,
          guardianName: err.fields['guardian.name'],
          guardianPhone: err.fields['guardian.phone'],
          guardianEmail: err.fields['guardian.email'],
        });
      }
      setSubmitError(err instanceof Error ? err.message : 'Could not add this player. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title="Add player"
      description="New players start with On trial status and pending registration documents."
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => handleClose(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="add-player-form" variant="primary" loading={submitting}>
            {submitting ? 'Adding player…' : 'Add player'}
          </Button>
        </>
      }
    >
      <form id="add-player-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            ref={firstNameRef}
            label="First name"
            name="firstName"
            autoComplete="given-name"
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value);
              clearError('firstName');
            }}
            error={errors.firstName}
            placeholder="e.g. Aarav"
          />
          <TextField
            ref={lastNameRef}
            label="Last name"
            name="lastName"
            autoComplete="family-name"
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value);
              clearError('lastName');
            }}
            error={errors.lastName}
            placeholder="e.g. Srinivasan"
          />
        </div>

        <TextField
          ref={dobRef}
          label="Date of birth"
          name="dateOfBirth"
          type="date"
          max={todayISO()}
          value={dateOfBirth}
          onChange={(e) => {
            setDateOfBirth(e.target.value);
            clearError('dateOfBirth');
          }}
          error={errors.dateOfBirth}
          hint={derivedAgeGroup ? `Recommended age group: ${derivedAgeGroup}` : 'Age group is derived automatically from date of birth.'}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Squad"
            name="squadId"
            value={squadId}
            onValueChange={(v) => {
              setSquadId(v);
              clearError('squadId');
            }}
            placeholder="Choose squad…"
            options={squads.map((s) => ({ value: s.id, label: `${s.name} (${s.ageGroup})` }))}
            error={errors.squadId}
          />
          <Select
            label="Training batch"
            name="batchId"
            value={batchId}
            onValueChange={(v) => {
              setBatchId(v);
              clearError('batchId');
            }}
            placeholder="Choose batch…"
            options={batches.map((b) => ({ value: b.id, label: b.name }))}
            error={errors.batchId}
          />
        </div>

        <div className="border-t border-line-subtle pt-4">
          <p className="mb-3 text-label font-medium text-ink">Parent or guardian contact</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              ref={guardianNameRef}
              label="Guardian name"
              name="guardianName"
              value={guardianName}
              onChange={(e) => {
                setGuardianName(e.target.value);
                clearError('guardianName');
              }}
              error={errors.guardianName}
              placeholder="e.g. Deepa Srinivasan"
              className="sm:col-span-2"
            />
            <Select
              label="Relation"
              name="relation"
              value={relation}
              onValueChange={(v) => setRelation(v as Guardian['relation'])}
              options={RELATION_OPTIONS}
            />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <TextField
              ref={guardianPhoneRef}
              label="Mobile number"
              name="guardianPhone"
              type="tel"
              inputMode="tel"
              spellCheck={false}
              value={guardianPhone}
              onChange={(e) => {
                setGuardianPhone(e.target.value);
                clearError('guardianPhone');
              }}
              error={errors.guardianPhone}
              placeholder="98401 23456"
            />
            <TextField
              ref={guardianEmailRef}
              label="Email"
              optional
              name="guardianEmail"
              type="email"
              spellCheck={false}
              value={guardianEmail}
              onChange={(e) => {
                setGuardianEmail(e.target.value);
                clearError('guardianEmail');
              }}
              error={errors.guardianEmail}
              placeholder="parent@example.com"
            />
          </div>
        </div>
      </form>
    </Dialog>
  );
}
