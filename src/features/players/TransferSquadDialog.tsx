import { useState, type FormEvent } from 'react';
import { ApiError, transferPlayerEnrollment } from '@/data/api';
import { todayISO } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { Batch, Squad } from '@/types/domain';
import type { PlayerListItem } from '@/types/views';

export function TransferSquadDialog({
  open,
  onOpenChange,
  player,
  squads,
  batches,
  onTransferred,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  player: PlayerListItem;
  squads: Squad[];
  batches: Batch[];
  onTransferred: () => void;
}) {
  const toast = useToast();
  const [squadId, setSquadId] = useState(player.squadId);
  const [batchId, setBatchId] = useState(player.batchId);
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [changeReason, setChangeReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ squadId?: string; batchId?: string; effectiveFrom?: string }>({});

  function handleClose(next: boolean) {
    if (submitting) return;
    if (!next) {
      setSquadId(player.squadId);
      setBatchId(player.batchId);
      setEffectiveFrom(todayISO());
      setChangeReason('');
      setErrors({});
      setSubmitError(null);
    }
    onOpenChange(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nextErrors: { squadId?: string; batchId?: string; effectiveFrom?: string } = {};
    if (!squadId) nextErrors.squadId = 'Select a target squad.';
    if (!batchId) nextErrors.batchId = 'Select a training batch.';
    if (!effectiveFrom) nextErrors.effectiveFrom = 'Choose an effective date.';
    if (squadId === player.squadId && batchId === player.batchId) {
      setSubmitError('Choose a different squad or batch to record a transfer.');
      return;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const updated = await transferPlayerEnrollment(player.id, {
        squadId,
        batchId,
        effectiveFrom,
        changeReason: changeReason.trim() || undefined,
      });
      toast.success('Enrollment updated', `${updated.fullName} moved to ${updated.squadName}.`);
      onOpenChange(false);
      onTransferred();
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors({
          squadId: err.fields.squadId,
          batchId: err.fields.batchId,
          effectiveFrom: err.fields.effectiveFrom,
        });
      }
      setSubmitError(err instanceof Error ? err.message : 'Could not transfer player.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title="Transfer squad or batch"
      description={`Previous enrollment history for ${player.fullName} is preserved automatically.`}
      size="sm"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => handleClose(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="transfer-squad-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving transfer…' : 'Save transfer'}
          </Button>
        </>
      }
    >
      <form id="transfer-squad-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}

        <Select
          label="Squad"
          name="squadId"
          value={squadId}
          onValueChange={(v) => {
            setSquadId(v);
            setErrors((p) => ({ ...p, squadId: undefined }));
            setSubmitError(null);
          }}
          options={squads.map((s) => ({ value: s.id, label: `${s.name} (${s.ageGroup})` }))}
          error={errors.squadId}
        />

        <Select
          label="Training batch"
          name="batchId"
          value={batchId}
          onValueChange={(v) => {
            setBatchId(v);
            setErrors((p) => ({ ...p, batchId: undefined }));
            setSubmitError(null);
          }}
          options={batches.map((b) => ({ value: b.id, label: b.name }))}
          error={errors.batchId}
        />

        <TextField
          label="Effective from"
          name="effectiveFrom"
          type="date"
          value={effectiveFrom}
          onChange={(e) => {
            setEffectiveFrom(e.target.value);
            setErrors((p) => ({ ...p, effectiveFrom: undefined }));
          }}
          error={errors.effectiveFrom}
        />

        <TextField
          label="Reason"
          optional
          name="changeReason"
          value={changeReason}
          onChange={(e) => setChangeReason(e.target.value)}
          placeholder="e.g. Coach recommendation to play up"
        />
      </form>
    </Dialog>
  );
}
