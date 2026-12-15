import { useState, type FormEvent } from 'react';
import { ApiError, updateStaff } from '@/data/api';
import { isValidIndianMobile } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { Role, Squad, StaffMemberRecord } from '@/types/domain';

const ROLE_OPTIONS: SelectOption[] = [
  { value: 'coach', label: 'Coach (assigned squads only)' },
  { value: 'admin', label: 'Administrator (full academy access)' },
];

export function EditStaffDialog({
  open,
  onOpenChange,
  staffMember,
  isSelf,
  squads,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staffMember: StaffMemberRecord;
  isSelf: boolean;
  squads: Squad[];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(staffMember.name);
  const [phone, setPhone] = useState(staffMember.phone);
  const [role, setRole] = useState<Role>(staffMember.role);
  const [squadIds, setSquadIds] = useState<string[]>(staffMember.squadIds);
  const [errors, setErrors] = useState<{ name?: string; phone?: string; squadIds?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleClose(next: boolean) {
    if (submitting) return;
    onOpenChange(next);
  }

  function toggleSquad(id: string) {
    setSquadIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    if (errors.squadIds) setErrors((p) => ({ ...p, squadIds: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nextErrors: { name?: string; phone?: string } = {};
    if (name.trim().length < 2) nextErrors.name = 'Enter a full name (at least 2 characters).';
    if (!phone.trim() || !isValidIndianMobile(phone.trim())) {
      nextErrors.phone = 'Enter a valid 10-digit Indian mobile number.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const updated = await updateStaff(staffMember.id, {
        name: name.trim(),
        phone: phone.trim(),
        ...(isSelf ? {} : { role }),
        ...(role === 'coach' ? { squadIds } : {}),
      });
      toast.success('Staff permissions updated', `Saved changes for ${updated.name}.`);
      onOpenChange(false);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors({
          name: err.fields.name,
          phone: err.fields.phone,
          squadIds: err.fields.squadIds,
        });
      }
      setSubmitError(err instanceof Error ? err.message : 'Could not update staff member.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title={`Edit ${staffMember.name}`}
      description={staffMember.email}
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => handleClose(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="edit-staff-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="edit-staff-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Full name"
            name="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
            }}
            error={errors.name}
          />
          <TextField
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
          />
        </div>

        <Select
          label="Role"
          name="role"
          value={role}
          disabled={isSelf}
          onValueChange={(v) => {
            const nextRole = v as Role;
            setRole(nextRole);
            if (nextRole === 'admin') setSquadIds([]);
          }}
          options={ROLE_OPTIONS}
          hint={isSelf ? 'You cannot remove your own administrator role.' : undefined}
        />

        {role === 'coach' && (
          <fieldset className="border-t border-line-subtle pt-4">
            <legend className="mb-1.5 text-label text-ink">Assigned squads</legend>
            <p className="mb-3 text-meta text-ink-secondary">
              Changes apply immediately on the coach’s next request.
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
