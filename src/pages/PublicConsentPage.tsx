import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { CheckCircle2, FileWarning } from 'lucide-react';
import { ApiError, getPublicConsent, submitPublicConsent } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatDateTime, isValidIndianMobile } from '@/lib/format';
import { formTypeLabel } from '@/lib/status';
import { Badge } from '@/components/ui/Badge';
import { AcademyCrest, ClubRibbon } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';
import { TextField } from '@/components/ui/TextField';
import type { Guardian } from '@/types/domain';

const RELATION_OPTIONS: SelectOption[] = [
  { value: 'Father', label: 'Father' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Guardian', label: 'Guardian' },
];

export function PublicConsentPage() {
  const { token = '' } = useParams();
  const consentRes = useResource(`public-consent:${token}`, (signal) => getPublicConsent(token, signal));

  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const [signerName, setSignerName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState<Guardian['relation']>('Father');
  const [signerPhone, setSignerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    status: 'granted' | 'declined';
    signedAt: string;
    signerName: string;
  } | null>(null);

  const consent = consentRes.data;

  async function handleSubmit(decision: 'granted' | 'declined', e?: FormEvent) {
    e?.preventDefault();
    if (!consent) return;

    if (signerName.trim().length < 2) {
      setSubmitError('Enter the parent or guardian full name.');
      return;
    }
    if (!isValidIndianMobile(signerPhone.trim())) {
      setSubmitError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (decision === 'granted') {
      for (const ch of consent.choicesSchema) {
        if (ch.required && choices[ch.key] !== true) {
          setSubmitError(`Please check "${ch.label}" to grant consent.`);
          return;
        }
      }
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitPublicConsent(token, {
        decision,
        explicitChoices: choices,
        signerName: signerName.trim(),
        guardianRelation,
        signerPhone: signerPhone.trim(),
      });
      setSubmittedResult(result);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Could not record consent submission.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas px-4 py-8 text-ink">
      <ClubRibbon className="fixed inset-x-0 top-0 z-[var(--z-sticky)]" />
      <main className="mx-auto w-full max-w-xl">
        <div className="mb-6 text-center">
          <AcademyCrest size="md" className="mx-auto mb-3" />
          <h1 className="text-title text-ink">{consent?.academyName ?? 'Football Academy'}</h1>
          <p className="mt-1 text-table text-ink-secondary">Parent & Guardian Consent Form</p>
        </div>

        {consentRes.status === 'loading' ? (
          <Panel bodyClassName="p-6 space-y-3">
            <LoadingRegion label="Loading consent form">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-20 w-full" />
            </LoadingRegion>
          </Panel>
        ) : consentRes.status === 'error' ? (
          <Panel>
            {consentRes.error instanceof ApiError && (consentRes.error.status === 404 || consentRes.error.status === 410) ? (
              <EmptyState
                icon={<FileWarning className="size-5" />}
                title={consentRes.error.status === 410 ? 'Consent link expired' : 'Consent link unavailable'}
                description={consentRes.error.message}
              />
            ) : (
              <ErrorState title="Could not open consent form" error={consentRes.error} onRetry={consentRes.reload} />
            )}
          </Panel>
        ) : !consent ? (
          <Panel><EmptyState title="Consent form not found" /></Panel>
        ) : submittedResult || consent.status !== 'pending' ? (
          <Panel bodyClassName="p-6 text-center space-y-3">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-success-subtle text-success-ink">
              <CheckCircle2 className="size-6" aria-hidden="true" />
            </div>
            <h2 className="text-heading text-ink">
              {submittedResult
                ? submittedResult.status === 'granted'
                  ? 'Consent recorded'
                  : 'Response recorded'
                : `Consent status: ${consent.status}`}
            </h2>
            <p className="text-table text-ink-secondary">
              {consent.title} ({consent.formVersion}) for <strong>{consent.playerFirstName}</strong> ({consent.squadName})
            </p>
            {(submittedResult?.signedAt || consent.signedAt) && (
              <p className="tabular text-meta text-ink-secondary">
                Recorded by {submittedResult?.signerName ?? consent.signerName} on{' '}
                {formatDateTime((submittedResult?.signedAt ?? consent.signedAt)!)}
              </p>
            )}
          </Panel>
        ) : (
          <Panel bodyClassName="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line-subtle pb-4">
              <div>
                <h2 className="text-heading text-ink">{consent.title}</h2>
                <p className="mt-1 text-table text-ink-secondary">
                  Player: <strong className="font-medium text-ink">{consent.playerFirstName}</strong> ({consent.squadName})
                </p>
              </div>
              <Badge tone="neutral" dot={false}>
                {formTypeLabel[consent.formType]} · {consent.formVersion}
              </Badge>
            </div>

            <div className="rounded-control border border-line-subtle bg-surface-muted p-4 text-table leading-relaxed text-ink">
              {consent.consentTextSnapshot}
            </div>

            <form onSubmit={(e) => void handleSubmit('granted', e)} noValidate className="space-y-4">
              {submitError && (
                <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
                  {submitError}
                </div>
              )}

              <fieldset className="space-y-2.5">
                <legend className="text-label font-medium text-ink">Explicit consent choices</legend>
                {consent.choicesSchema.map((ch) => (
                  <label
                    key={ch.key}
                    className="flex cursor-pointer items-start gap-3 rounded-control border border-line-subtle bg-surface p-3 text-table hover:bg-surface-muted"
                  >
                    <input
                      type="checkbox"
                      checked={choices[ch.key] === true}
                      onChange={(e) => setChoices((prev) => ({ ...prev, [ch.key]: e.target.checked }))}
                      className="mt-0.5 size-4 rounded accent-accent"
                    />
                    <span className="text-ink">
                      {ch.label}
                      {ch.required && <span className="ml-1 text-meta text-ink-secondary">(Required to grant)</span>}
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Parent / guardian full name"
                  name="signerName"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Enter your full name"
                />
                <Select
                  label="Relationship to player"
                  name="guardianRelation"
                  value={guardianRelation}
                  onValueChange={(v) => setGuardianRelation(v as Guardian['relation'])}
                  options={RELATION_OPTIONS}
                />
              </div>

              <TextField
                label="Mobile number"
                name="signerPhone"
                type="tel"
                inputMode="tel"
                value={signerPhone}
                onChange={(e) => setSignerPhone(e.target.value)}
                placeholder="98401 23456"
              />

              <p className="text-meta text-ink-secondary">
                Submitting this form records your digital guardian acknowledgement, chosen permissions, date and timestamp in the academy’s consent log.
              </p>

              <div className="flex flex-col-reverse gap-2 border-t border-line-subtle pt-4 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmit('declined')}
                >
                  Decline
                </Button>
                <Button type="submit" variant="primary" loading={submitting}>
                  {submitting ? 'Submitting…' : 'Grant consent'}
                </Button>
              </div>
            </form>
          </Panel>
        )}
      </main>
    </div>
  );
}
