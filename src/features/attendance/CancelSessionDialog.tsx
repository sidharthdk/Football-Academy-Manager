import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/TextField';

const QUICK_REASONS = [
  'Ground waterlogged after rain',
  'Coach unavailable',
  'Ground maintenance',
];

export function CancelSessionDialog({
  open,
  onOpenChange,
  squadName,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  squadName: string;
  pending: boolean;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('Ground waterlogged after rain');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleConfirm() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Enter a short reason so staff and parents know why the session was cancelled.');
      inputRef.current?.focus();
      return;
    }
    onConfirm(trimmed);
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
      title={`Cancel ${squadName} session?`}
      description="This marks the session as cancelled on the schedule and prevents attendance from being recorded until restored."
      confirmLabel={pending ? 'Cancelling…' : 'Cancel session'}
      cancelLabel="Keep session"
      tone="danger"
      pending={pending}
      onConfirm={handleConfirm}
    >
      <div className="space-y-3">
        <TextField
          ref={inputRef}
          label="Cancellation reason"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError(null);
          }}
          error={error ?? undefined}
          placeholder="e.g. Heavy rain at Velachery Turf"
        />
        <div className="flex flex-wrap gap-1.5">
          {QUICK_REASONS.map((preset) => (
            <Button
              key={preset}
              size="sm"
              variant={reason === preset ? 'primary' : 'secondary'}
              onClick={() => {
                setReason(preset);
                if (error) setError(null);
              }}
            >
              {preset}
            </Button>
          ))}
        </div>
      </div>
    </ConfirmDialog>
  );
}
