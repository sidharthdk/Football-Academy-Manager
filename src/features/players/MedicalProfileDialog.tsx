import { useState, type FormEvent } from 'react';
import { ApiError, updatePlayerMedical } from '@/data/api';
import { isValidIndianMobile } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { BloodGroup, MedicalProfile } from '@/types/domain';

const BLOOD_GROUP_OPTIONS: SelectOption[] = [
  { value: 'unset', label: 'Not recorded' },
  { value: 'A+', label: 'A+' },
  { value: 'A-', label: 'A-' },
  { value: 'B+', label: 'B+' },
  { value: 'B-', label: 'B-' },
  { value: 'AB+', label: 'AB+' },
  { value: 'AB-', label: 'AB-' },
  { value: 'O+', label: 'O+' },
  { value: 'O-', label: 'O-' },
];

export function MedicalProfileDialog({
  open,
  onOpenChange,
  studentId,
  playerName,
  initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  playerName: string;
  initial: MedicalProfile | null;
  onSaved: (medical: MedicalProfile) => void;
}) {
  const toast = useToast();
  const [bloodGroup, setBloodGroup] = useState<string>(initial?.bloodGroup ?? 'unset');
  const [allergies, setAllergies] = useState(initial?.allergies ?? '');
  const [medicalConditions, setMedicalConditions] = useState(initial?.medicalConditions ?? '');
  const [medications, setMedications] = useState(initial?.medications ?? '');
  const [emergencyName, setEmergencyName] = useState(initial?.emergencyContactName ?? '');
  const [emergencyRelation, setEmergencyRelation] = useState(initial?.emergencyContactRelation ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(initial?.emergencyContactPhone ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | undefined>(undefined);

  function handleClose(next: boolean) {
    if (submitting) return;
    onOpenChange(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (emergencyPhone.trim() && !isValidIndianMobile(emergencyPhone.trim())) {
      setPhoneError('Enter a valid 10-digit Indian mobile number or leave blank.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setPhoneError(undefined);
    try {
      const saved = await updatePlayerMedical(studentId, {
        bloodGroup: bloodGroup === 'unset' ? null : (bloodGroup as BloodGroup),
        allergies: allergies.trim() || null,
        medicalConditions: medicalConditions.trim() || null,
        medications: medications.trim() || null,
        emergencyContactName: emergencyName.trim() || null,
        emergencyContactRelation: emergencyRelation.trim() || null,
        emergencyContactPhone: emergencyPhone.trim() || null,
      });
      toast.success('Medical profile saved', `Updated medical & emergency info for ${playerName}.`);
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiError && err.fields?.emergencyContactPhone) {
        setPhoneError(err.fields.emergencyContactPhone);
      }
      setSubmitError(err instanceof Error ? err.message : 'Could not update medical profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title="Edit medical & emergency info"
      description={`Restricted health notes for ${playerName}. Every update is recorded in the audit log.`}
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => handleClose(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="medical-profile-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving…' : 'Save medical info'}
          </Button>
        </>
      }
    >
      <form id="medical-profile-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}

        <Select
          label="Blood group"
          name="bloodGroup"
          value={bloodGroup}
          onValueChange={setBloodGroup}
          options={BLOOD_GROUP_OPTIONS}
        />

        <TextField
          label="Allergies"
          optional
          name="allergies"
          value={allergies}
          onChange={(e) => setAllergies(e.target.value)}
          placeholder="e.g. None known, or peanuts"
        />

        <TextField
          label="Medical conditions"
          optional
          name="medicalConditions"
          value={medicalConditions}
          onChange={(e) => setMedicalConditions(e.target.value)}
          placeholder="e.g. Mild exercise-induced asthma"
        />

        <TextField
          label="Regular medications"
          optional
          name="medications"
          value={medications}
          onChange={(e) => setMedications(e.target.value)}
          placeholder="e.g. Salbutamol inhaler in kit bag"
        />

        <div className="border-t border-line-subtle pt-4">
          <p className="mb-3 text-label font-medium text-ink">Emergency contact</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Contact name"
              optional
              name="emergencyContactName"
              value={emergencyName}
              onChange={(e) => setEmergencyName(e.target.value)}
              placeholder="e.g. Dr. Ramesh Iyer"
            />
            <TextField
              label="Relation"
              optional
              name="emergencyContactRelation"
              value={emergencyRelation}
              onChange={(e) => setEmergencyRelation(e.target.value)}
              placeholder="e.g. Uncle / Family doctor"
            />
          </div>
          <TextField
            className="mt-4"
            label="Emergency mobile"
            optional
            name="emergencyContactPhone"
            type="tel"
            inputMode="tel"
            value={emergencyPhone}
            onChange={(e) => {
              setEmergencyPhone(e.target.value);
              if (phoneError) setPhoneError(undefined);
            }}
            error={phoneError}
            placeholder="98401 23456"
          />
        </div>
      </form>
    </Dialog>
  );
}
