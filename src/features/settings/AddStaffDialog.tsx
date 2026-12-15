import { useRef, useState, type FormEvent } from 'react';
import { ApiError, inviteStaff } from '@/data/api';
import { isValidEmail, isValidIndianMobile } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { Role, Squad } from '@/types/domain';

const ROLE_OPTIONS: SelectOption[] = [
  { value: 'coach', label: 'Coach (assigned squads only)' },
  { value: 'admin', label: 'Administrator (full academy access)' },
];

interface FormErrors {
  name?: string;
  email?: string;
  phone?: string;
  squadIds?: string;
}

export function AddStaffDialog({
  open,
  onOpenChange,
  squads,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  squads: Squad[];
  onCreated: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('coach');
  const [squadIds, setSquadIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  function resetForm() {
    setName('');
    setEmail('');
    setPhone('');
    setRole('coach');
    setSquadIds([]);
    setErrors({});
    setSubmitError(null);
  }

  function handleClose(next: boolean) {
    if (submitting) return;
    if (!next) resetForm();
    onOpenChange(next);
  }

  function toggleSquad(id: string) {
    setSquadIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    if (errors.squadIds) setErrors((p) => ({ ...p, squadIds: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nextErrors: FormErrors = {};
    if (name.trim().length < 2) nextErrors.name = 'Enter a full name (at least 2 characters).';
    if (!email.trim() || !isValidEmail(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!phone.trim() || !isValidIndianMobile(phone.trim())) {
      nextErrors.phone = 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.name) nameRef.current?.focus();
      else if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.phone) phoneRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await inviteStaff({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        role,
        squadIds: role === 'coach' ? squadIds : [],
      });
      toast.success('Staff invite sent', `${result.user.name} was invited as ${result.user.role}.`);
      resetForm();
      onOpenChange(false);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors({
          name: err.fields.name,
          email: err.fields.email,
          phone: err.fields.phone,
          squadIds: err.fields.squadIds,
        });
      }
      setSubmitError(err instanceof Error ? err.message : 'Could not invite staff member.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title="Invite staff member"
      description="Sends a Clerk sign-in invitation and creates the staff permissions record."
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => handleClose(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="add-staff-form" variant="primary" loading={submitting}>
            {submitting ? 'Sending invite…' : 'Send invite'}
          </Button>
        </>
      }
    >
      <form id="add-staff-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}

        <TextField
          ref={nameRef}
          label="Full name"
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
          }}
          error={errors.name}
          placeholder="e.g. Karthik Subramanian"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            ref={emailRef}
            label="Email address"
            name="email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
            }}
            error={errors.email}
            placeholder="coach@academy.in"
          />
          <TextField
            ref={phoneRef}
            label="Mobile number"
            name="phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (errors.phone) setErrors((p) => ({ ...p, phone: undefined }));
            }}
            error={errors.phone}
            placeholder="98401 23456"
          />
        </div>

        <Select
          label="Role"
          name="role"
          value={role}
          onValueChange={(v) => {
            const nextRole = v as Role;
            setRole(nextRole);
            if (nextRole === 'admin') setSquadIds([]);
          }}
          options={ROLE_OPTIONS}
        />

        {role === 'coach' && (
          <fieldset className="border-t border-line-subtle pt-4">
            <legend className="mb-1.5 text-label text-ink">Assigned squads</legend>
            <p className="mb-3 text-meta text-ink-secondary">
              Coaches can only open players, attendance and dashboards for checked squads.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {squads.map((sq) => {
                const checked = squadIds.includes(sq.id);
                return (
                  <label
                    key={sq.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-control border border-line-subtle bg-surface px-3 py-2 text-table hover:bg-surface-muted"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSquad(sq.id)}
                      className="size-4 rounded accent-accent"
                    />
                    <span className="min-w-0 truncate text-ink">
                      {sq.name} <span className="text-meta text-ink-secondary">({sq.ageGroup})</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.squadIds && <p className="mt-1.5 text-meta text-error-ink">{errors.squadIds}</p>}
          </fieldset>
        )}
      </form>
    </Dialog>
  );
}
