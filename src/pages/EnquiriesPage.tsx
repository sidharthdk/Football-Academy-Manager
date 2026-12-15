import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CalendarPlus, Phone, Plus, UserCheck, UserPlus } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, listEnquiries, listTrials, updateEnquiry, updateTrial } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { cn } from '@/lib/cn';
import { formatPhone, formatShortDate, formatTime, phoneHref, pluralise, relativeDay } from '@/lib/format';
import { enquiryStatusMeta, trialStatusMeta } from '@/lib/status';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { SearchInput } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { AddEnquiryDialog, BookTrialDialog, ConvertEnquiryDialog } from '@/features/enquiries/EnquiryDialogs';
import type { Enquiry, EnquiryStatus, TrialStatus } from '@/types/domain';

const ENQUIRY_STATUS_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'trial-booked', label: 'Trial booked' },
  { value: 'converted', label: 'Joined' },
  { value: 'closed', label: 'Closed' },
];

const TRIAL_STATUS_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'unconfirmed', label: 'Not confirmed' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'attended', label: 'Attended' },
  { value: 'missed', label: 'Missed' },
];

export function EnquiriesPage() {
  const { user } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = searchParams.get('tab') === 'trials' ? 'trials' : 'enquiries';
  const statusFilter = searchParams.get('status') ?? 'all';
  const trialStatusFilter = searchParams.get('tstatus') ?? 'all';
  const [searchText, setSearchText] = useState(searchParams.get('q') ?? '');

  const [addOpen, setAddOpen] = useState(false);
  const [bookTarget, setBookTarget] = useState<Enquiry | null>(null);
  const [convertTarget, setConvertTarget] = useState<Enquiry | null>(null);

  const enqRes = useResource(
    `enquiries:${user.id}:${statusFilter}:${searchText.trim()}`,
    (signal) =>
      listEnquiries(
        {
          status: statusFilter === 'all' ? undefined : (statusFilter as EnquiryStatus),
          q: searchText.trim() || undefined,
          limit: 50,
        },
        signal,
      ),
  );

  const trialsRes = useResource(`trials:${user.id}:${trialStatusFilter}`, (signal) =>
    listTrials(
      { status: trialStatusFilter === 'all' ? undefined : (trialStatusFilter as TrialStatus) },
      signal,
    ),
  );

  const refRes = useResource(`reference:${user.id}`, (signal) => getReferenceData(signal));

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  async function handleStatusChange(enquiry: Enquiry, nextStatus: EnquiryStatus) {
    try {
      await updateEnquiry(enquiry.id, { status: nextStatus });
      toast.success('Enquiry updated', `${enquiry.childName} marked as ${enquiryStatusMeta[nextStatus].label}.`);
      enqRes.reload();
    } catch (err) {
      toast.error('Could not update enquiry', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  async function handleTrialStatusChange(trialId: string, childName: string, nextStatus: TrialStatus) {
    try {
      await updateTrial(trialId, { status: nextStatus });
      toast.success('Trial updated', `${childName} marked as ${trialStatusMeta[nextStatus].label}.`);
      trialsRes.reload();
    } catch (err) {
      toast.error('Could not update trial', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  const enquiries = enqRes.data?.items ?? [];
  const trials = trialsRes.data ?? [];
  const locations = refRes.data?.locations ?? [];
  const squads = refRes.data?.squads ?? [];
  const batches = refRes.data?.batches ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enquiries & Trials"
        description="Track parent leads, callback due dates, trial sessions and player conversions."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setAddOpen(true)}>
            Log enquiry
          </Button>
        }
      />

      <div className="inline-flex rounded-control border border-line-subtle bg-surface p-0.5" role="tablist" aria-label="Enquiries and trials views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'enquiries'}
          onClick={() => updateParam('tab', null)}
          className={cn(
            'rounded-md px-3.5 py-1.5 text-label font-medium transition-colors duration-150',
            tab === 'enquiries' ? 'bg-accent-subtle text-accent-ink' : 'text-ink-secondary hover:text-ink',
          )}
        >
          Enquiries ({enqRes.data?.total ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'trials'}
          onClick={() => updateParam('tab', 'trials')}
          className={cn(
            'rounded-md px-3.5 py-1.5 text-label font-medium transition-colors duration-150',
            tab === 'trials' ? 'bg-accent-subtle text-accent-ink' : 'text-ink-secondary hover:text-ink',
          )}
        >
          Trial bookings ({trials.length})
        </button>
      </div>

      {tab === 'enquiries' ? (
        <Panel>
          <div className="flex flex-col gap-2.5 border-b border-line-subtle p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <SearchInput
              label="Search enquiries"
              placeholder="Search child, guardian or mobile…"
              value={searchText}
              onValueChange={setSearchText}
              className="sm:max-w-xs"
            />
            <Select
              label="Filter by status"
              hideLabel
              inlineLabel="Status"
              width="auto"
              value={statusFilter}
              onValueChange={(v) => updateParam('status', v)}
              options={ENQUIRY_STATUS_OPTIONS}
            />
          </div>

          {enqRes.status === 'loading' ? (
            <SkeletonRows rows={6} label="Loading enquiries" />
          ) : enqRes.status === 'error' ? (
            <ErrorState title="Could not load enquiries" error={enqRes.error} onRetry={enqRes.reload} />
          ) : enquiries.length === 0 ? (
            <EmptyState
              icon={<UserPlus className="size-5" />}
              title="No enquiries found"
              description="New walk-in, website and referral leads will appear here."
              action={<Button variant="primary" onClick={() => setAddOpen(true)}>Log enquiry</Button>}
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table caption="Academy enquiries">
                  <THead>
                    <TR>
                      <TH>Child</TH>
                      <TH>Guardian</TH>
                      <TH>Source</TH>
                      <TH>Follow-up due</TH>
                      <TH>Status</TH>
                      <TH className="text-right">Actions</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {enquiries.map((enq) => {
                      const meta = enquiryStatusMeta[enq.status];
                      return (
                        <TR key={enq.id} className="hover:bg-surface-muted">
                          <TD>
                            <p className="font-medium text-ink">{enq.childName}</p>
                            <p className="text-meta text-ink-secondary">{enq.ageGroup}</p>
                          </TD>
                          <TD>
                            <p className="text-table text-ink">{enq.guardianName}</p>
                            <a href={phoneHref(enq.phone)} className="tabular inline-flex items-center gap-1 text-meta text-accent-ink hover:underline">
                              <Phone className="size-3" aria-hidden="true" />
                              {formatPhone(enq.phone)}
                            </a>
                          </TD>
                          <TD className="text-table text-ink-secondary">{enq.source}</TD>
                          <TD className="tabular text-table text-ink">
                            {formatShortDate(enq.followUpDue)}
                            <span className="block text-meta text-ink-secondary">{relativeDay(enq.followUpDue)}</span>
                          </TD>
                          <TD>
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </TD>
                          <TD className="text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {enq.convertedStudentId ? (
                                <Link
                                  to={`/players/${enq.convertedStudentId}`}
                                  className="inline-flex h-8 items-center rounded-control px-2.5 text-label font-medium text-accent-ink hover:bg-accent-subtle"
                                >
                                  View player
                                </Link>
                              ) : (
                                <>
                                  {enq.status === 'new' && (
                                    <Button size="sm" onClick={() => void handleStatusChange(enq, 'contacted')}>
                                      Mark contacted
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    icon={<CalendarPlus className="size-3.5" aria-hidden="true" />}
                                    onClick={() => setBookTarget(enq)}
                                    disabled={!refRes.data}
                                  >
                                    Book trial
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    icon={<UserCheck className="size-3.5" aria-hidden="true" />}
                                    onClick={() => setConvertTarget(enq)}
                                    disabled={!refRes.data}
                                  >
                                    Convert
                                  </Button>
                                </>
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
                {enquiries.map((enq) => {
                  const meta = enquiryStatusMeta[enq.status];
                  return (
                    <li key={enq.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-body font-medium text-ink">{enq.childName}</p>
                          <p className="text-meta text-ink-secondary">{enq.ageGroup} · {enq.source}</p>
                        </div>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-meta">
                        <span className="truncate text-ink-secondary">{enq.guardianName}</span>
                        <a href={phoneHref(enq.phone)} className="tabular font-medium text-accent-ink">{formatPhone(enq.phone)}</a>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {enq.convertedStudentId ? (
                          <Link to={`/players/${enq.convertedStudentId}`} className="text-label font-medium text-accent-ink">
                            View player profile
                          </Link>
                        ) : (
                          <>
                            <Button size="sm" onClick={() => setBookTarget(enq)} disabled={!refRes.data}>Book trial</Button>
                            <Button size="sm" variant="primary" onClick={() => setConvertTarget(enq)} disabled={!refRes.data}>Convert</Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Panel>
      ) : (
        <Panel>
          <div className="flex items-center justify-between gap-3 border-b border-line-subtle p-4 sm:px-5">
            <p className="text-meta text-ink-secondary">{pluralise(trials.length, 'trial booking')}</p>
            <Select
              label="Filter trials by status"
              hideLabel
              inlineLabel="Status"
              width="auto"
              value={trialStatusFilter}
              onValueChange={(v) => updateParam('tstatus', v)}
              options={TRIAL_STATUS_OPTIONS}
            />
          </div>

          {trialsRes.status === 'loading' ? (
            <SkeletonRows rows={5} label="Loading trial bookings" />
          ) : trialsRes.status === 'error' ? (
            <ErrorState title="Could not load trials" error={trialsRes.error} onRetry={trialsRes.reload} />
          ) : trials.length === 0 ? (
            <EmptyState title="No trial bookings" description="Book a trial from any enquiry to schedule an evaluation session." />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {trials.map((t) => {
                const meta = trialStatusMeta[t.status];
                return (
                  <li key={t.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-body font-medium text-ink">{t.childName}</span>
                        <span className="text-meta text-ink-secondary">{t.ageGroup}</span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      <p className="tabular mt-1 text-meta text-ink-secondary">
                        {formatShortDate(t.date)} at {formatTime(t.time)} · {t.locationName}
                        {t.squadName ? ` · ${t.squadName}` : ''}
                      </p>
                      <a href={phoneHref(t.guardianPhone)} className="tabular mt-1 inline-flex items-center gap-1 text-meta text-accent-ink hover:underline">
                        <Phone className="size-3" aria-hidden="true" />
                        {formatPhone(t.guardianPhone)}
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {t.status !== 'confirmed' && t.status !== 'attended' && (
                        <Button size="sm" onClick={() => void handleTrialStatusChange(t.id, t.childName, 'confirmed')}>Confirm</Button>
                      )}
                      {t.status !== 'attended' && (
                        <Button size="sm" variant="primary" onClick={() => void handleTrialStatusChange(t.id, t.childName, 'attended')}>Attended</Button>
                      )}
                      {t.status !== 'missed' && t.status !== 'attended' && (
                        <Button size="sm" onClick={() => void handleTrialStatusChange(t.id, t.childName, 'missed')}>Missed</Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      )}

      <AddEnquiryDialog open={addOpen} onOpenChange={setAddOpen} onCreated={() => enqRes.reload()} />
      {bookTarget && (
        <BookTrialDialog
          open={Boolean(bookTarget)}
          onOpenChange={(n) => !n && setBookTarget(null)}
          enquiry={bookTarget}
          locations={locations}
          squads={squads}
          onBooked={() => {
            enqRes.reload();
            trialsRes.reload();
          }}
        />
      )}
      {convertTarget && (
        <ConvertEnquiryDialog
          open={Boolean(convertTarget)}
          onOpenChange={(n) => !n && setConvertTarget(null)}
          enquiry={convertTarget}
          squads={squads}
          batches={batches}
          onConverted={(playerId) => {
            enqRes.reload();
            navigate(`/players/${playerId}`);
          }}
        />
      )}
    </div>
  );
}
