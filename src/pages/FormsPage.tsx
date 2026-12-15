import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FileSignature, History, Plus, ShieldOff } from 'lucide-react';
import { useSession } from '@/app/session';
import { listConsents, listConsentTemplates, withdrawConsent } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatDateTime, formatShortDateYear } from '@/lib/format';
import { consentStatusMeta, formTypeLabel } from '@/lib/status';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { SearchInput, TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { ConsentHistoryDialog, SendConsentDialog } from '@/features/forms/ConsentDialogs';
import type { ConsentRecord, ConsentStatus } from '@/types/domain';

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Awaiting signature' },
  { value: 'granted', label: 'Granted' },
  { value: 'declined', label: 'Declined' },
  { value: 'withdrawn', label: 'Withdrawn' },
  { value: 'expired', label: 'Expired' },
];

export function FormsPage() {
  const { user } = useSession();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get('status') ?? 'all';
  const [searchText, setSearchText] = useState('');

  const [sendOpen, setSendOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<ConsentRecord | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<ConsentRecord | null>(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const consentsRes = useResource(
    `consents:${user.id}:${statusFilter}:${searchText.trim()}`,
    (signal) =>
      listConsents(
        {
          status: statusFilter === 'all' ? undefined : (statusFilter as ConsentStatus),
          q: searchText.trim() || undefined,
          limit: 50,
        },
        signal,
      ),
  );
  const templatesRes = useResource(`consent-templates:${user.id}`, (signal) => listConsentTemplates(signal));

  const records = consentsRes.data?.items ?? [];
  const templates = templatesRes.data ?? [];

  async function handleWithdraw() {
    if (!withdrawTarget || withdrawReason.trim().length < 3) return;
    setWithdrawing(true);
    try {
      await withdrawConsent(withdrawTarget.id, withdrawReason.trim());
      toast.success('Consent withdrawn', `${withdrawTarget.templateTitle} for ${withdrawTarget.playerName} withdrawn.`);
      setWithdrawTarget(null);
      setWithdrawReason('');
      consentsRes.reload();
    } catch (err) {
      toast.error('Could not withdraw consent', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setWithdrawing(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Forms & Consents"
        description="Issue versioned guardian consent links and preserve explicit choice and withdrawal records."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => setSendOpen(true)}
            disabled={templates.length === 0}
          >
            Send consent request
          </Button>
        }
      />

      <Panel>
        <div className="flex flex-col gap-2.5 border-b border-line-subtle p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <SearchInput
            label="Search consent records"
            placeholder="Search player, code or form title…"
            value={searchText}
            onValueChange={setSearchText}
            className="sm:max-w-xs"
          />
          <Select
            label="Filter by consent status"
            hideLabel
            inlineLabel="Status"
            width="auto"
            value={statusFilter}
            onValueChange={(v) => {
              const next = new URLSearchParams(searchParams);
              if (v === 'all') next.delete('status');
              else next.set('status', v);
              setSearchParams(next, { replace: true });
            }}
            options={STATUS_OPTIONS}
          />
        </div>

        {consentsRes.status === 'loading' ? (
          <SkeletonRows rows={6} label="Loading consent records" />
        ) : consentsRes.status === 'error' ? (
          <ErrorState title="Could not load consent records" error={consentsRes.error} onRetry={consentsRes.reload} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<FileSignature className="size-5" />}
            title="No consent records match"
            description="Send a versioned consent link to record explicit parent or guardian acknowledgements."
            action={templates.length > 0 && <Button variant="primary" onClick={() => setSendOpen(true)}>Send consent request</Button>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Table caption="Player forms and consent records">
                <THead>
                  <TR>
                    <TH>Player</TH>
                    <TH>Form & version</TH>
                    <TH>Guardian</TH>
                    <TH>Sent / Signed</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {records.map((r) => {
                    const meta = consentStatusMeta[r.status];
                    return (
                      <TR key={r.id} className="hover:bg-surface-muted">
                        <TD>
                          <Link to={`/players/${r.studentId}`} className="font-medium text-ink hover:text-accent-ink hover:underline">
                            {r.playerName}
                          </Link>
                          <p className="text-meta text-ink-secondary">{r.squadName}</p>
                        </TD>
                        <TD>
                          <p className="text-table text-ink">{r.templateTitle}</p>
                          <p className="text-meta text-ink-secondary">{formTypeLabel[r.formType]} · {r.formVersion}</p>
                        </TD>
                        <TD className="text-table text-ink-secondary">
                          {r.signerName ?? r.guardianName}
                          {r.guardianRelation ? ` (${r.guardianRelation})` : ''}
                        </TD>
                        <TD className="tabular text-table text-ink-secondary">
                          Sent {formatShortDateYear(r.sentOn)}
                          {r.signedAt && <span className="block text-meta">Signed {formatDateTime(r.signedAt)}</span>}
                        </TD>
                        <TD><Badge tone={meta.tone}>{meta.label}</Badge></TD>
                        <TD className="text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              icon={<History className="size-3.5" aria-hidden="true" />}
                              onClick={() => setHistoryTarget(r)}
                            >
                              History
                            </Button>
                            {r.status === 'granted' && (
                              <Button
                                size="sm"
                                icon={<ShieldOff className="size-3.5" aria-hidden="true" />}
                                onClick={() => setWithdrawTarget(r)}
                              >
                                Withdraw
                              </Button>
                            )}
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>

            <ul className="divide-y divide-line-subtle md:hidden">
              {records.map((r) => {
                const meta = consentStatusMeta[r.status];
                return (
                  <li key={r.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-body font-medium text-ink">{r.playerName}</p>
                        <p className="text-meta text-ink-secondary">{r.templateTitle} ({r.formVersion})</p>
                      </div>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <p className="text-meta text-ink-secondary">
                      {r.signerName ?? r.guardianName} · Sent {formatShortDateYear(r.sentOn)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => setHistoryTarget(r)}>History</Button>
                      {r.status === 'granted' && (
                        <Button size="sm" onClick={() => setWithdrawTarget(r)}>Withdraw</Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Panel>

      {sendOpen && (
        <SendConsentDialog
          open={sendOpen}
          onOpenChange={setSendOpen}
          templates={templates}
          onSent={() => consentsRes.reload()}
        />
      )}

      {historyTarget && (
        <ConsentHistoryDialog
          open={Boolean(historyTarget)}
          onOpenChange={(n) => !n && setHistoryTarget(null)}
          consentId={historyTarget.id}
          title={`${historyTarget.playerName} · ${historyTarget.templateTitle} (${historyTarget.formVersion})`}
        />
      )}

      {withdrawTarget && (
        <ConfirmDialog
          open={Boolean(withdrawTarget)}
          onOpenChange={(n) => !n && setWithdrawTarget(null)}
          title={`Withdraw ${withdrawTarget.templateTitle}?`}
          description={`Marks consent as withdrawn for ${withdrawTarget.playerName} while preserving the original signature history.`}
          confirmLabel="Withdraw consent"
          tone="danger"
          pending={withdrawing}
          onConfirm={() => void handleWithdraw()}
        >
          <TextField
            label="Withdrawal reason"
            name="withdrawReason"
            value={withdrawReason}
            onChange={(e) => setWithdrawReason(e.target.value)}
            placeholder="e.g. Guardian requested withdrawal of photo consent"
            hint={withdrawReason.trim().length < 3 ? 'Enter at least 3 characters.' : undefined}
          />
        </ConfirmDialog>
      )}
    </div>
  );
}
