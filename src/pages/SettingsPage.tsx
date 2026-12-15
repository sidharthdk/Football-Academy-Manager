import { useState } from 'react';
import { MailCheck, Pencil, Plus, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, listStaff, resendStaffInvite, updateStaff } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatPhone, phoneHref, pluralise } from '@/lib/format';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { AddStaffDialog } from '@/features/settings/AddStaffDialog';
import { EditStaffDialog } from '@/features/settings/EditStaffDialog';
import type { StaffMemberRecord, UserStatus } from '@/types/domain';

const staffStatusMeta: Record<UserStatus, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'success' },
  invited: { label: 'Invited', tone: 'warning' },
  deactivated: { label: 'Deactivated', tone: 'error' },
};

export function SettingsPage() {
  const { user: currentUser, refreshSession } = useSession();
  const toast = useToast();

  const staffRes = useResource(`staff:${currentUser.id}`, (signal) => listStaff({}, signal));
  const refRes = useResource(`reference:${currentUser.id}`, (signal) => getReferenceData(signal));

  const [addOpen, setAddOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMemberRecord | null>(null);
  const [toggleTarget, setToggleTarget] = useState<StaffMemberRecord | null>(null);
  const [toggling, setToggling] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const staffList = staffRes.data ?? [];
  const squads = refRes.data?.squads ?? [];
  const batches = refRes.data?.batches ?? [];
  const locations = refRes.data?.locations ?? [];
  const squadNameMap = new Map(squads.map((s) => [s.id, s.name]));
  const staffNameMap = new Map(staffList.map((s) => [s.id, s.name]));

  async function handleConfirmToggle() {
    if (!toggleTarget) return;
    setToggling(true);
    const nextActive = !toggleTarget.isActive;
    try {
      await updateStaff(toggleTarget.id, { isActive: nextActive });
      toast.success(
        nextActive ? 'Staff reactivated' : 'Staff deactivated',
        nextActive
          ? `${toggleTarget.name} can sign in again.`
          : `${toggleTarget.name}’s academy access has been revoked immediately.`,
      );
      setToggleTarget(null);
      staffRes.reload();
    } catch (err) {
      toast.error('Could not update access', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setToggling(false);
    }
  }

  async function handleResendInvite(member: StaffMemberRecord) {
    setResendingId(member.id);
    try {
      await resendStaffInvite(member.id);
      toast.success('Invitation resent', `Sent a fresh Clerk sign-in invite to ${member.email}.`);
    } catch (err) {
      toast.error('Could not resend invite', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setResendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage academy staff accounts, coach squad assignments and access permissions."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => setAddOpen(true)}
            disabled={!refRes.data}
          >
            Invite staff
          </Button>
        }
      />

      <Panel
        title="Staff & coach access"
        titleId="staff-access-heading"
        description={
          staffRes.status === 'success'
            ? `${pluralise(staffList.length, 'staff account')} · Role and squad access enforced on the server`
            : 'Administrators and coaches'
        }
      >
        {staffRes.status === 'loading' ? (
          <SkeletonRows rows={6} label="Loading academy staff" />
        ) : staffRes.status === 'error' ? (
          <ErrorState title="Could not load staff accounts" error={staffRes.error} onRetry={staffRes.reload} />
        ) : staffList.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="size-5" />}
            title="No staff accounts yet"
            description="Invite coaches and administrators to grant access."
            action={
              <Button variant="primary" onClick={() => setAddOpen(true)}>
                Invite staff
              </Button>
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <Table caption="Academy staff directory">
                <THead>
                  <TR>
                    <TH>Staff member</TH>
                    <TH>Role</TH>
                    <TH>Squad scope</TH>
                    <TH>Contact</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {staffList.map((member) => {
                    const st = staffStatusMeta[member.status];
                    const isSelf = member.id === currentUser.id;
                    const assignedNames = member.squadIds.map((id) => squadNameMap.get(id) ?? id);
                    return (
                      <TR key={member.id} className="hover:bg-surface-muted">
                        <TD>
                          <p className="font-medium text-ink">
                            {member.name}
                            {isSelf && <span className="ml-1.5 text-meta font-normal text-ink-secondary">(You)</span>}
                          </p>
                          <p className="text-meta text-ink-secondary">{member.email}</p>
                        </TD>
                        <TD className="whitespace-nowrap">
                          <Badge tone={member.role === 'admin' ? 'accent' : 'neutral'} dot={false}>
                            {member.role === 'admin' ? 'Administrator' : 'Coach'}
                          </Badge>
                        </TD>
                        <TD>
                          {member.role === 'admin' ? (
                            <span className="text-meta text-ink-secondary">All squads</span>
                          ) : assignedNames.length > 0 ? (
                            <span className="text-table text-ink">{assignedNames.join(', ')}</span>
                          ) : (
                            <span className="text-meta text-ink-secondary">No squads assigned</span>
                          )}
                        </TD>
                        <TD className="whitespace-nowrap">
                          <a
                            href={phoneHref(member.phone)}
                            className="tabular text-table text-ink-secondary hover:text-accent-ink hover:underline"
                          >
                            {formatPhone(member.phone)}
                          </a>
                        </TD>
                        <TD className="whitespace-nowrap">
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </TD>
                        <TD className="text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {member.status === 'invited' && (
                              <Button
                                size="sm"
                                loading={resendingId === member.id}
                                icon={<MailCheck className="size-3.5" aria-hidden="true" />}
                                onClick={() => void handleResendInvite(member)}
                              >
                                Resend
                              </Button>
                            )}
                            <Button
                              size="sm"
                              icon={<Pencil className="size-3.5" aria-hidden="true" />}
                              aria-label={`Edit ${member.name}`}
                              onClick={() => setEditingStaff(member)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              disabled={isSelf}
                              aria-label={
                                member.isActive
                                  ? `Deactivate ${member.name}`
                                  : `Reactivate ${member.name}`
                              }
                              icon={
                                member.isActive ? (
                                  <UserX className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <UserCheck className="size-3.5" aria-hidden="true" />
                                )
                              }
                              onClick={() => setToggleTarget(member)}
                            >
                              {member.isActive ? 'Deactivate' : 'Reactivate'}
                            </Button>
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>

            {/* Mobile card list (375px safe) */}
            <ul className="divide-y divide-line-subtle md:hidden">
              {staffList.map((member) => {
                const st = staffStatusMeta[member.status];
                const isSelf = member.id === currentUser.id;
                const assignedNames = member.squadIds.map((id) => squadNameMap.get(id) ?? id);
                return (
                  <li key={member.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-body font-medium text-ink">
                          {member.name}
                          {isSelf && <span className="ml-1 text-meta font-normal text-ink-secondary">(You)</span>}
                        </p>
                        <p className="truncate text-meta text-ink-secondary">{member.email}</p>
                      </div>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-meta text-ink-secondary">
                      <Badge tone={member.role === 'admin' ? 'accent' : 'neutral'} dot={false}>
                        {member.role === 'admin' ? 'Administrator' : 'Coach'}
                      </Badge>
                      <span className="tabular">{formatPhone(member.phone)}</span>
                    </div>

                    <p className="text-meta text-ink-secondary">
                      {member.role === 'admin'
                        ? 'All squads'
                        : assignedNames.length > 0
                          ? `Squads: ${assignedNames.join(', ')}`
                          : 'No squads assigned'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button size="sm" onClick={() => setEditingStaff(member)}>
                        Edit access
                      </Button>
                      {member.status === 'invited' && (
                        <Button
                          size="sm"
                          loading={resendingId === member.id}
                          onClick={() => void handleResendInvite(member)}
                        >
                          Resend invite
                        </Button>
                      )}
                      {!isSelf && (
                        <Button size="sm" onClick={() => setToggleTarget(member)}>
                          {member.isActive ? 'Deactivate' : 'Reactivate'}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Panel>

      {/* Squad & Ground Structure Overview */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          className="lg:col-span-7"
          title="Squads & lead coaches"
          titleId="squads-overview-heading"
          description={`${pluralise(squads.length, 'active squad')} across Chennai grounds`}
        >
          {refRes.status === 'loading' ? (
            <SkeletonRows rows={4} label="Loading squads" />
          ) : refRes.status === 'error' ? (
            <ErrorState title="Could not load squads" error={refRes.error} onRetry={refRes.reload} />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {squads.map((sq) => (
                <li key={sq.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="text-table font-medium text-ink">
                      {sq.name} <span className="font-normal text-ink-secondary">({sq.ageGroup})</span>
                    </p>
                  </div>
                  <span className="text-meta text-ink-secondary">
                    {sq.coachId ? (staffNameMap.get(sq.coachId) ?? 'Assigned coach') : 'No lead coach'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          className="lg:col-span-5"
          title="Grounds & training batches"
          titleId="grounds-overview-heading"
          description={`${pluralise(locations.length, 'ground')} · ${pluralise(batches.length, 'batch')}`}
        >
          {refRes.status === 'loading' ? (
            <SkeletonRows rows={4} label="Loading grounds and batches" />
          ) : refRes.status === 'error' ? (
            <ErrorState title="Could not load grounds" error={refRes.error} onRetry={refRes.reload} />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {locations.map((loc) => {
                const locBatches = batches.filter((b) => b.locationId === loc.id);
                return (
                  <li key={loc.id} className="px-4 py-3 sm:px-5">
                    <p className="text-table font-medium text-ink">{loc.name}</p>
                    <p className="text-meta text-ink-secondary">{loc.area}</p>
                    <p className="mt-1 text-meta text-ink-secondary">
                      {locBatches.map((b) => b.name).join(' · ') || 'No active batches'}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <AddStaffDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        squads={squads}
        onCreated={() => {
          staffRes.reload();
        }}
      />

      {editingStaff && (
        <EditStaffDialog
          key={editingStaff.id}
          open={Boolean(editingStaff)}
          onOpenChange={(next) => {
            if (!next) setEditingStaff(null);
          }}
          staffMember={editingStaff}
          isSelf={editingStaff.id === currentUser.id}
          squads={squads}
          onSaved={() => {
            staffRes.reload();
            refRes.reload();
            if (editingStaff.id === currentUser.id) {
              void refreshSession();
            }
          }}
        />
      )}

      {toggleTarget && (
        <ConfirmDialog
          open={Boolean(toggleTarget)}
          onOpenChange={(next) => {
            if (!next) setToggleTarget(null);
          }}
          title={
            toggleTarget.isActive
              ? `Deactivate ${toggleTarget.name}?`
              : `Reactivate ${toggleTarget.name}?`
          }
          description={
            toggleTarget.isActive
              ? 'This immediately blocks their access on the backend and removes active coach squad assignments while preserving session history.'
              : 'This restores staff portal sign-in access for this account.'
          }
          confirmLabel={toggleTarget.isActive ? 'Deactivate staff' : 'Reactivate staff'}
          cancelLabel="Cancel"
          tone={toggleTarget.isActive ? 'danger' : 'primary'}
          pending={toggling}
          onConfirm={() => void handleConfirmToggle()}
        />
      )}
    </div>
  );
}
