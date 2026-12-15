import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { IndianRupee, MessageSquarePlus, Phone, Plus } from 'lucide-react';
import { useSession } from '@/app/session';
import { listFeeCategories, listFeeCharges } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatPaiseINR, formatPhone, formatShortDateYear, phoneHref } from '@/lib/format';
import { feeChargeStatusMeta } from '@/lib/status';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { SearchInput } from '@/components/ui/TextField';
import {
  AddFeeChargeDialog,
  FeeChargeDetailDialog,
  FeeFollowupDialog,
  RecordPaymentDialog,
} from '@/features/fees/FeeDialogs';
import type { FeeChargeRecord, FeeChargeStatus } from '@/types/domain';

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partial', label: 'Partial' },
  { value: 'paid', label: 'Paid' },
  { value: 'waived', label: 'Waived' },
];

export function FeesPage() {
  const { user } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get('status') ?? 'all';
  const [searchText, setSearchText] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<FeeChargeRecord | null>(null);
  const [followupTarget, setFollowupTarget] = useState<FeeChargeRecord | null>(null);
  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);

  const chargesRes = useResource(
    `fees:${user.id}:${statusFilter}:${searchText.trim()}`,
    (signal) =>
      listFeeCharges(
        {
          status: statusFilter === 'all' ? undefined : (statusFilter as FeeChargeStatus),
          q: searchText.trim() || undefined,
          limit: 50,
        },
        signal,
      ),
  );
  const categoriesRes = useResource(`fee-categories:${user.id}`, (signal) => listFeeCategories(signal));

  const charges = chargesRes.data?.items ?? [];
  const summary = chargesRes.data?.summary ?? { outstandingPaise: 0, overduePaise: 0, collectedMonthPaise: 0 };
  const categories = categoriesRes.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees & Collections"
        description="Track fee charges, partial payments and parent follow-ups in INR."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => setAddOpen(true)}
            disabled={categories.length === 0}
          >
            Add fee charge
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-surface border border-line-subtle bg-line-subtle sm:grid-cols-3">
        <div className="bg-surface p-4 sm:p-5">
          <p className="text-label text-ink-secondary">Outstanding balance</p>
          <p className="font-display tabular mt-1.5 text-figure text-ink">{formatPaiseINR(summary.outstandingPaise)}</p>
        </div>
        <div className="bg-surface p-4 sm:p-5">
          <p className="text-label text-ink-secondary">Overdue balance</p>
          <p className="font-display tabular mt-1.5 text-figure text-error-ink">{formatPaiseINR(summary.overduePaise)}</p>
        </div>
        <div className="bg-surface p-4 sm:p-5">
          <p className="text-label text-ink-secondary">Collected this month</p>
          <p className="font-display tabular mt-1.5 text-figure text-success-ink">{formatPaiseINR(summary.collectedMonthPaise)}</p>
        </div>
      </div>

      <Panel>
        <div className="flex flex-col gap-2.5 border-b border-line-subtle p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <SearchInput
            label="Search fee charges"
            placeholder="Search player, code, period or guardian…"
            value={searchText}
            onValueChange={setSearchText}
            className="sm:max-w-xs"
          />
          <Select
            label="Filter by fee status"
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

        {chargesRes.status === 'loading' ? (
          <SkeletonRows rows={6} label="Loading fee records" />
        ) : chargesRes.status === 'error' ? (
          <ErrorState title="Could not load fee records" error={chargesRes.error} onRetry={chargesRes.reload} />
        ) : charges.length === 0 ? (
          <EmptyState
            icon={<IndianRupee className="size-5" />}
            title="No fee charges match"
            description="Add a fee charge to begin recording payments and reminders."
            action={categories.length > 0 && <Button variant="primary" onClick={() => setAddOpen(true)}>Add fee charge</Button>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Table caption="Player fee charges and balances">
                <THead>
                  <TR>
                    <TH>Player</TH>
                    <TH>Fee & period</TH>
                    <TH>Due date</TH>
                    <TH>Charged / Paid</TH>
                    <TH>Balance</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {charges.map((c) => {
                    const meta = feeChargeStatusMeta[c.status];
                    return (
                      <TR key={c.id} className="hover:bg-surface-muted">
                        <TD>
                          <Link to={`/players/${c.studentId}`} className="font-medium text-ink hover:text-accent-ink hover:underline">
                            {c.playerName}
                          </Link>
                          <p className="text-meta text-ink-secondary">{c.squadName}</p>
                        </TD>
                        <TD>
                          <p className="text-table text-ink">{c.periodLabel}</p>
                          <p className="text-meta text-ink-secondary">{c.categoryName}</p>
                        </TD>
                        <TD className="tabular text-table text-ink">{formatShortDateYear(c.dueDate)}</TD>
                        <TD className="tabular text-table text-ink-secondary">
                          {formatPaiseINR(c.amountPaise - c.discountPaise)} / {formatPaiseINR(c.paidPaise)}
                        </TD>
                        <TD className="tabular font-medium text-ink">{formatPaiseINR(c.balancePaise)}</TD>
                        <TD><Badge tone={meta.tone}>{meta.label}</Badge></TD>
                        <TD className="text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {c.balancePaise > 0 && c.status !== 'waived' && (
                              <>
                                <Button size="sm" variant="primary" onClick={() => setPayTarget(c)}>
                                  Record payment
                                </Button>
                                <Button
                                  size="sm"
                                  aria-label={`Log follow-up for ${c.playerName}`}
                                  icon={<MessageSquarePlus className="size-3.5" aria-hidden="true" />}
                                  onClick={() => setFollowupTarget(c)}
                                >
                                  Follow-up
                                </Button>
                              </>
                            )}
                            <Button size="sm" onClick={() => setDetailTargetId(c.id)}>Details</Button>
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>

            <ul className="divide-y divide-line-subtle md:hidden">
              {charges.map((c) => {
                const meta = feeChargeStatusMeta[c.status];
                return (
                  <li key={c.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-body font-medium text-ink">{c.playerName}</p>
                        <p className="text-meta text-ink-secondary">{c.periodLabel} · Due {formatShortDateYear(c.dueDate)}</p>
                      </div>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <div className="flex items-center justify-between text-table">
                      <span className="text-ink-secondary">Balance</span>
                      <span className="tabular font-semibold text-ink">{formatPaiseINR(c.balancePaise)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {c.balancePaise > 0 && c.status !== 'waived' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => setPayTarget(c)}>Record payment</Button>
                          <Button size="sm" onClick={() => setFollowupTarget(c)}>Follow-up</Button>
                        </>
                      )}
                      <Button size="sm" onClick={() => setDetailTargetId(c.id)}>Details</Button>
                      {c.guardianPhone && (
                        <a href={phoneHref(c.guardianPhone)} className="tabular ml-auto inline-flex items-center gap-1 text-meta font-medium text-accent-ink">
                          <Phone className="size-3" aria-hidden="true" />
                          {formatPhone(c.guardianPhone)}
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Panel>

      {addOpen && (
        <AddFeeChargeDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          categories={categories}
          onCreated={() => chargesRes.reload()}
        />
      )}
      {payTarget && (
        <RecordPaymentDialog
          open={Boolean(payTarget)}
          onOpenChange={(n) => !n && setPayTarget(null)}
          charge={payTarget}
          onRecorded={() => chargesRes.reload()}
        />
      )}
      {followupTarget && (
        <FeeFollowupDialog
          open={Boolean(followupTarget)}
          onOpenChange={(n) => !n && setFollowupTarget(null)}
          charge={followupTarget}
          onLogged={() => chargesRes.reload()}
        />
      )}
      {detailTargetId && (
        <FeeChargeDetailDialog
          open={Boolean(detailTargetId)}
          onOpenChange={(n) => !n && setDetailTargetId(null)}
          chargeId={detailTargetId}
          onChanged={() => chargesRes.reload()}
        />
      )}
    </div>
  );
}
