import { useState, type FormEvent } from 'react';
import {
  ApiError,
  createFeeCharge,
  getFeeChargeDetail,
  listPlayers,
  logFeeFollowup,
  recordFeePayment,
  voidFeePayment,
} from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatDateTime, formatPaiseINR, formatShortDateYear, rupeesToPaise, todayISO } from '@/lib/format';
import { feeChargeStatusMeta, paymentMethodLabel } from '@/lib/status';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { FeeCategory, FeeChargeRecord, FeePaymentRecord, FollowupChannel, PaymentMethod } from '@/types/domain';

const METHOD_OPTIONS: SelectOption[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
];

const CHANNEL_OPTIONS: SelectOption[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'phone', label: 'Phone call' },
  { value: 'email', label: 'Email' },
  { value: 'in-person', label: 'In person' },
];

export function AddFeeChargeDialog({
  open,
  onOpenChange,
  categories,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: FeeCategory[];
  onCreated: () => void;
}) {
  const toast = useToast();
  const [playerQuery, setPlayerQuery] = useState('');
  const [studentId, setStudentId] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [periodLabel, setPeriodLabel] = useState('January 2027');
  const [amountRupees, setAmountRupees] = useState(
    categories[0] ? String(Math.round(categories[0].defaultAmountPaise / 100)) : '3800',
  );
  const [discountRupees, setDiscountRupees] = useState('0');
  const [dueDate, setDueDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const playersRes = useResource(open ? `fee-players:${playerQuery.trim()}` : 'fee-players:closed', (signal) =>
    open ? listPlayers({ q: playerQuery.trim() || undefined, limit: 30 }, signal) : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 30 }),
  );
  const players = playersRes.data?.items ?? [];

  function handleCategoryChange(nextId: string) {
    setCategoryId(nextId);
    const cat = categories.find((c) => c.id === nextId);
    if (cat) setAmountRupees(String(cat.defaultAmountPaise / 100));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const amt = Number(amountRupees);
    const disc = Number(discountRupees || '0');
    if (!studentId || !categoryId || !periodLabel.trim() || !dueDate || !Number.isFinite(amt) || amt <= 0) {
      setSubmitError('Choose a player, fee category, valid rupee amount and due date.');
      return;
    }
    if (!Number.isFinite(disc) || disc < 0 || disc > amt) {
      setSubmitError('Discount must be between 0 and fee amount.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const charge = await createFeeCharge({
        studentId,
        categoryId,
        periodLabel: periodLabel.trim(),
        amountPaise: rupeesToPaise(amt),
        discountPaise: rupeesToPaise(disc),
        dueDate,
        notes: notes.trim() || undefined,
      });
      toast.success('Fee charge added', `${charge.playerName} · ${charge.periodLabel}`);
      onOpenChange(false);
      onCreated();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create fee charge.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title="Add fee charge"
      description="Creates an INR fee record and tracks partial payments without invoices."
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="add-fee-form" variant="primary" loading={submitting}>
            {submitting ? 'Adding…' : 'Add fee charge'}
          </Button>
        </>
      }
    >
      <form id="add-fee-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <TextField
          label="Find player"
          name="playerQuery"
          value={playerQuery}
          onChange={(e) => setPlayerQuery(e.target.value)}
          placeholder="Type player name or code…"
        />
        <Select
          label="Player"
          name="studentId"
          value={studentId}
          onValueChange={setStudentId}
          placeholder={playersRes.status === 'loading' ? 'Loading players…' : 'Select player…'}
          options={players.map((p) => ({
            value: p.id,
            label: `${p.fullName} (${p.squadName})`,
          }))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Fee category"
            name="categoryId"
            value={categoryId}
            onValueChange={handleCategoryChange}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
          <TextField
            label="Fee period"
            name="periodLabel"
            value={periodLabel}
            onChange={(e) => setPeriodLabel(e.target.value)}
            placeholder="e.g. January 2027"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label="Amount (INR)"
            name="amountRupees"
            type="number"
            min="1"
            step="1"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
          />
          <TextField
            label="Discount (INR)"
            name="discountRupees"
            type="number"
            min="0"
            step="1"
            value={discountRupees}
            onChange={(e) => setDiscountRupees(e.target.value)}
          />
          <TextField
            label="Due date"
            name="dueDate"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>
        <TextField label="Notes" optional name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </form>
    </Dialog>
  );
}

export function RecordPaymentDialog({
  open,
  onOpenChange,
  charge,
  onRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  charge: FeeChargeRecord;
  onRecorded: () => void;
}) {
  const toast = useToast();
  const [amountRupees, setAmountRupees] = useState(String(charge.balancePaise / 100));
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [referenceCode, setReferenceCode] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey] = useState(() => `web-${crypto.randomUUID()}`);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const rupees = Number(amountRupees);
    const paise = Number.isFinite(rupees) ? rupeesToPaise(rupees) : 0;
    if (paise <= 0 || paise > charge.balancePaise) {
      setSubmitError(`Enter an amount between ₹1 and remaining balance ${formatPaiseINR(charge.balancePaise)}.`);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await recordFeePayment(charge.id, {
        amountPaise: paise,
        paymentDate,
        paymentMethod,
        referenceCode: referenceCode.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });
      toast.success(
        'Payment recorded',
        `${formatPaiseINR(res.payment.amountPaise)} received from ${charge.playerName}.`,
      );
      onOpenChange(false);
      onRecorded();
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Could not record payment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title="Record payment"
      description={`${charge.playerName} · ${charge.periodLabel} · Balance ${formatPaiseINR(charge.balancePaise)}`}
      size="sm"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="record-payment-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving…' : 'Save payment'}
          </Button>
        </>
      }
    >
      <form id="record-payment-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <TextField
          label="Amount received (INR)"
          name="amountRupees"
          type="number"
          min="1"
          step="0.01"
          max={String(charge.balancePaise / 100)}
          value={amountRupees}
          onChange={(e) => setAmountRupees(e.target.value)}
          hint={`Partial payments are supported up to ${formatPaiseINR(charge.balancePaise)}.`}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Method" name="paymentMethod" value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)} options={METHOD_OPTIONS} />
          <TextField label="Payment date" name="paymentDate" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
        </div>
        <TextField
          label="UPI / transaction reference"
          optional
          name="referenceCode"
          value={referenceCode}
          onChange={(e) => setReferenceCode(e.target.value)}
          placeholder="e.g. UTR40918273"
        />
        <TextField label="Notes" optional name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </form>
    </Dialog>
  );
}

export function FeeFollowupDialog({
  open,
  onOpenChange,
  charge,
  onLogged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  charge: FeeChargeRecord;
  onLogged: () => void;
}) {
  const toast = useToast();
  const [channel, setChannel] = useState<FollowupChannel>('whatsapp');
  const [outcome, setOutcome] = useState('');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (outcome.trim().length < 2) {
      setSubmitError('Enter a short summary of the reminder or parent response.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await logFeeFollowup(charge.id, {
        channel,
        outcome: outcome.trim(),
        nextFollowupDate: nextFollowupDate || undefined,
      });
      toast.success('Follow-up logged', `Recorded reminder for ${charge.playerName}.`);
      onOpenChange(false);
      onLogged();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not log follow-up.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title="Log fee follow-up"
      description={`${charge.playerName} · ${charge.guardianName}`}
      size="sm"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="log-followup-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving…' : 'Log follow-up'}
          </Button>
        </>
      }
    >
      <form id="log-followup-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}
        <Select label="Channel" name="channel" value={channel} onValueChange={(v) => setChannel(v as FollowupChannel)} options={CHANNEL_OPTIONS} />
        <TextField
          label="Outcome / reminder note"
          name="outcome"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          placeholder="e.g. Sent WhatsApp fee reminder, parent will pay by Friday"
        />
        <TextField
          label="Next follow-up date"
          optional
          name="nextFollowupDate"
          type="date"
          value={nextFollowupDate}
          onChange={(e) => setNextFollowupDate(e.target.value)}
        />
      </form>
    </Dialog>
  );
}

export function FeeChargeDetailDialog({
  open,
  onOpenChange,
  chargeId,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chargeId: string;
  onChanged: () => void;
}) {
  const toast = useToast();
  const detailRes = useResource(open ? `fee-detail:${chargeId}` : 'fee-detail:closed', (signal) =>
    open ? getFeeChargeDetail(chargeId, signal) : Promise.resolve(null),
  );

  const [voidTarget, setVoidTarget] = useState<FeePaymentRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  async function handleVoid() {
    if (!voidTarget || voidReason.trim().length < 3) return;
    setVoiding(true);
    try {
      await voidFeePayment(voidTarget.id, voidReason.trim());
      toast.success('Payment voided', 'Fee balance recalculated cleanly.');
      setVoidTarget(null);
      setVoidReason('');
      detailRes.reload();
      onChanged();
    } catch (err) {
      toast.error('Could not void payment', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setVoiding(false);
    }
  }

  const detail = detailRes.data;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={detail ? `${detail.charge.playerName} · ${detail.charge.periodLabel}` : 'Fee record details'}
        description={detail ? `${detail.charge.categoryName} · Due ${formatShortDateYear(detail.charge.dueDate)}` : undefined}
        size="lg"
        footer={<Button onClick={() => onOpenChange(false)}>Close</Button>}
      >
        {detailRes.status === 'loading' ? (
          <SkeletonRows rows={4} label="Loading fee history" />
        ) : detailRes.status === 'error' ? (
          <ErrorState title="Could not load fee details" error={detailRes.error} onRetry={detailRes.reload} />
        ) : !detail ? (
          <EmptyState title="Fee record not found" />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-3 rounded-control border border-line-subtle bg-surface-muted p-3.5 text-center">
              <div>
                <p className="text-meta text-ink-secondary">Charged</p>
                <p className="tabular mt-0.5 text-body font-semibold text-ink">
                  {formatPaiseINR(detail.charge.amountPaise - detail.charge.discountPaise)}
                </p>
              </div>
              <div>
                <p className="text-meta text-ink-secondary">Paid</p>
                <p className="tabular mt-0.5 text-body font-semibold text-success-ink">
                  {formatPaiseINR(detail.charge.paidPaise)}
                </p>
              </div>
              <div>
                <p className="text-meta text-ink-secondary">Balance</p>
                <p className="tabular mt-0.5 text-body font-semibold text-ink">
                  {formatPaiseINR(detail.charge.balancePaise)}
                </p>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-label font-medium text-ink">Payments</h3>
                <Badge tone={feeChargeStatusMeta[detail.charge.status].tone}>
                  {feeChargeStatusMeta[detail.charge.status].label}
                </Badge>
              </div>
              {detail.payments.length === 0 ? (
                <p className="text-meta text-ink-secondary">No payments recorded yet.</p>
              ) : (
                <ul className="divide-y divide-line-subtle rounded-control border border-line-subtle">
                  {detail.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="tabular text-table font-medium text-ink">
                          {formatPaiseINR(p.amountPaise)} · {paymentMethodLabel[p.paymentMethod]}
                          {p.voidedAt && <span className="ml-2 text-meta text-error-ink">(Voided)</span>}
                        </p>
                        <p className="text-meta text-ink-secondary">
                          {formatShortDateYear(p.paymentDate)} · {p.recordedByName}
                          {p.referenceCode ? ` · Ref ${p.referenceCode}` : ''}
                        </p>
                        {p.voidReason && <p className="text-meta text-error-ink">Reason: {p.voidReason}</p>}
                      </div>
                      {!p.voidedAt && (
                        <Button size="sm" onClick={() => setVoidTarget(p)}>Void</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-label font-medium text-ink">Follow-up history</h3>
              {detail.followups.length === 0 ? (
                <p className="text-meta text-ink-secondary">No follow-ups logged yet.</p>
              ) : (
                <ul className="divide-y divide-line-subtle rounded-control border border-line-subtle">
                  {detail.followups.map((f) => (
                    <li key={f.id} className="px-3.5 py-2.5">
                      <p className="text-table text-ink">{f.outcome}</p>
                      <p className="text-meta text-ink-secondary">
                        {f.channel.toUpperCase()} · {formatDateTime(f.remindedAt)} · {f.loggedByName}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Dialog>

      {voidTarget && (
        <ConfirmDialog
          open={Boolean(voidTarget)}
          onOpenChange={(n) => !n && setVoidTarget(null)}
          title={`Void payment of ${formatPaiseINR(voidTarget.amountPaise)}?`}
          description="The payment row stays in financial history as voided and the remaining balance recalculates automatically."
          confirmLabel="Void payment"
          tone="danger"
          pending={voiding}
          onConfirm={() => void handleVoid()}
        >
          <TextField
            label="Void reason"
            name="voidReason"
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            placeholder="e.g. Duplicate entry or bounced transfer"
            hint={voidReason.trim().length < 3 ? 'Enter at least 3 characters.' : undefined}
          />
        </ConfirmDialog>
      )}
    </>
  );
}
