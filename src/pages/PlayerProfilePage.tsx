import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Archive, ArrowLeft, ArrowLeftRight, HeartPulse, Mail, Phone, ShieldAlert } from 'lucide-react';
import { useSession } from '@/app/session';
import { ApiError, archivePlayer, getPlayerMedical, getPlayerProfile, getReferenceData } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { ageOn, formatDateTime, formatPhone, formatShortDateYear, phoneHref } from '@/lib/format';
import { attendanceStatusMeta, playerStatusMeta, registrationStatusMeta } from '@/lib/status';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { MedicalProfileDialog } from '@/features/players/MedicalProfileDialog';
import { TransferSquadDialog } from '@/features/players/TransferSquadDialog';
import type { MedicalProfile } from '@/types/domain';

export function PlayerProfilePage() {
  const { playerId = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, role } = useSession();

  const { status, data: player, error, reload } = useResource(`player:${user.id}:${playerId}`, (signal) =>
    getPlayerProfile(playerId, signal),
  );
  const refRes = useResource(role === 'admin' ? `reference:${user.id}` : 'reference:none', (signal) =>
    role === 'admin' ? getReferenceData(signal) : Promise.resolve(null),
  );

  const [medical, setMedical] = useState<MedicalProfile | null>(null);
  const [medicalState, setMedicalState] = useState<'idle' | 'loading' | 'loaded' | 'forbidden' | 'error'>('idle');
  const [medicalError, setMedicalError] = useState<string | null>(null);
  const [medicalDialogOpen, setMedicalDialogOpen] = useState(false);

  const [transferOpen, setTransferOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  async function handleViewMedical() {
    setMedicalState('loading');
    setMedicalError(null);
    try {
      const data = await getPlayerMedical(playerId);
      setMedical(data);
      setMedicalState('loaded');
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setMedicalState('forbidden');
        setMedicalError(err.message);
      } else {
        setMedicalState('error');
        setMedicalError(err instanceof Error ? err.message : 'Could not load medical profile.');
      }
    }
  }

  async function handleArchive() {
    if (!player) return;
    setArchiving(true);
    try {
      await archivePlayer(player.id);
      toast.success('Player archived', `${player.fullName} was archived while keeping historical attendance and fees.`);
      setArchiveOpen(false);
      navigate('/players', { replace: true });
    } catch (err) {
      toast.error('Could not archive player', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setArchiving(false);
    }
  }

  const backLink = (
    <Link
      to="/players"
      className="mb-4 inline-flex items-center gap-1.5 text-label font-medium text-ink-secondary hover:text-ink"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to Players & Squads
    </Link>
  );

  if (status === 'loading') {
    return (
      <div>
        {backLink}
        <Panel bodyClassName="p-6 space-y-4">
          <LoadingRegion label="Loading player profile">
            <div className="flex items-center gap-4">
              <Skeleton className="size-16 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-32" />
              </div>
            </div>
          </LoadingRegion>
        </Panel>
      </div>
    );
  }

  if (status === 'error') {
    if (error instanceof ApiError && error.status === 403) {
      return (
        <div>
          {backLink}
          <Panel>
            <EmptyState
              icon={<ShieldAlert className="size-5" />}
              title="Outside your assigned squads"
              description={error.message}
              action={<ButtonLink to="/players">Return to your squads</ButtonLink>}
            />
          </Panel>
        </div>
      );
    }
    return (
      <div>
        {backLink}
        <Panel>
          <ErrorState title="Could not load player profile" error={error} onRetry={reload} />
        </Panel>
      </div>
    );
  }

  if (!player) {
    return (
      <div>
        {backLink}
        <Panel>
          <EmptyState
            title="Player not found"
            description="No player record matches this link."
            action={<ButtonLink to="/players">View all players</ButtonLink>}
          />
        </Panel>
      </div>
    );
  }

  const stMeta = playerStatusMeta[player.status];
  const regMeta = registrationStatusMeta[player.registrationStatus];
  const guardians =
    player.guardians && player.guardians.length > 0
      ? player.guardians
      : [
          {
            id: 'primary',
            name: player.guardian.name,
            relation: player.guardian.relation,
            phone: player.guardian.phone,
            email: player.guardian.email,
            isPrimary: true,
            canPickup: true,
          },
        ];
  const enrollmentHistory = player.enrollmentHistory ?? [];

  return (
    <div className="space-y-6">
      <div>
        {backLink}
        <Panel bodyClassName="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <Avatar name={player.fullName} src={player.photoUrl} size="lg" />
              <div className="min-w-0">
                <h1 className="text-title text-ink">{player.fullName}</h1>
                <p className="mt-1 text-body text-ink-secondary">
                  {player.academyCode ? `${player.academyCode} · ` : ''}
                  {player.ageGroup} · {player.squadName}
                  {player.preferredPosition ? ` · ${player.preferredPosition}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {player.isPlayingUp && (
                <Badge tone="accent">
                  Playing up{player.eligibleAgeGroup ? ` (${player.eligibleAgeGroup})` : ''}
                </Badge>
              )}
              <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
              <Badge tone={regMeta.tone}>{regMeta.label}</Badge>
            </div>
          </div>

          {role === 'admin' && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-4">
              <Button
                size="sm"
                icon={<ArrowLeftRight className="size-3.5" aria-hidden="true" />}
                onClick={() => setTransferOpen(true)}
                disabled={!refRes.data}
              >
                Transfer squad / batch
              </Button>
              <Button
                size="sm"
                icon={<Archive className="size-3.5" aria-hidden="true" />}
                onClick={() => setArchiveOpen(true)}
              >
                Archive player
              </Button>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Panel className="lg:col-span-6" title="Training & registration" titleId="profile-training-heading" bodyClassName="px-5 pb-5">
          <dl className="divide-y divide-line-subtle text-table">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Squad</dt>
              <dd className="font-medium text-ink">{player.squadName}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Assigned batch</dt>
              <dd className="text-right font-medium text-ink">{player.batchName}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Ground</dt>
              <dd className="text-right text-ink">{player.locationName}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Lead coach</dt>
              <dd className="text-right text-ink">{player.coachName}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Date of birth</dt>
              <dd className="tabular text-right text-ink">
                {formatShortDateYear(player.dateOfBirth)} ({ageOn(player.dateOfBirth)} yrs)
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Joined academy</dt>
              <dd className="tabular text-right text-ink">{formatShortDateYear(player.joinedOn)}</dd>
            </div>
          </dl>
        </Panel>

        <Panel
          className="lg:col-span-6"
          title="Guardians & emergency contacts"
          titleId="profile-guardian-heading"
          description={`${guardians.length} linked contact${guardians.length === 1 ? '' : 's'}`}
          bodyClassName="px-5 pb-5"
        >
          <ul className="divide-y divide-line-subtle">
            {guardians.map((g) => (
              <li key={g.id} className="py-3 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-table font-medium text-ink">
                    {g.name} <span className="font-normal text-ink-secondary">({g.relation})</span>
                  </p>
                  {g.isPrimary && <Badge tone="accent" dot={false}>Primary</Badge>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta">
                  {g.phone && (
                    <a
                      href={phoneHref(g.phone)}
                      className="tabular inline-flex items-center gap-1.5 font-medium text-accent-ink hover:underline"
                    >
                      <Phone className="size-3.5" aria-hidden="true" />
                      {formatPhone(g.phone)}
                    </a>
                  )}
                  {g.alternatePhone && (
                    <a
                      href={phoneHref(g.alternatePhone)}
                      className="tabular inline-flex items-center gap-1 text-ink-secondary hover:text-accent-ink hover:underline"
                    >
                      Alt: {formatPhone(g.alternatePhone)}
                    </a>
                  )}
                  {g.email && (
                    <a
                      href={`mailto:${g.email}`}
                      className="inline-flex items-center gap-1.5 truncate text-accent-ink hover:underline"
                    >
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{g.email}</span>
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* Isolated Medical & Emergency Info (on-demand + audit logged) */}
      <Panel
        title="Medical & emergency profile"
        titleId="profile-medical-heading"
        description="Health notes are isolated from roster lists and audited when opened."
        action={
          <div className="flex items-center gap-2">
            {medicalState !== 'loaded' && (
              <Button
                size="sm"
                loading={medicalState === 'loading'}
                icon={<HeartPulse className="size-3.5" aria-hidden="true" />}
                onClick={() => void handleViewMedical()}
              >
                View medical & emergency info
              </Button>
            )}
            {role === 'admin' && medicalState === 'loaded' && (
              <Button size="sm" onClick={() => setMedicalDialogOpen(true)}>
                Edit medical info
              </Button>
            )}
          </div>
        }
      >
        {medicalState === 'idle' && (
          <div className="px-5 py-4 text-table text-ink-secondary">
            Click <strong className="font-medium text-ink">View medical & emergency info</strong> to load blood group, allergies, conditions and emergency contact details.
          </div>
        )}
        {medicalState === 'loading' && (
          <div className="p-5">
            <LoadingRegion label="Loading medical profile">
              <div className="space-y-2.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-64" />
              </div>
            </LoadingRegion>
          </div>
        )}
        {medicalState === 'forbidden' && (
          <EmptyState
            icon={<ShieldAlert className="size-5" />}
            title="Restricted to academy administrators"
            description={medicalError ?? 'Medical information access is restricted to administrators.'}
          />
        )}
        {medicalState === 'error' && (
          <ErrorState
            title="Could not load medical info"
            error={new Error(medicalError ?? 'Please try again.')}
            onRetry={() => void handleViewMedical()}
          />
        )}
        {medicalState === 'loaded' && medical && (
          <dl className="divide-y divide-line-subtle px-5 pb-5 text-table">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Blood group</dt>
              <dd className="font-medium text-ink">{medical.bloodGroup ?? 'Not recorded'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Allergies</dt>
              <dd className="text-right text-ink">{medical.allergies ?? 'None recorded'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Medical conditions</dt>
              <dd className="text-right text-ink">{medical.medicalConditions ?? 'None recorded'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Medications</dt>
              <dd className="text-right text-ink">{medical.medications ?? 'None recorded'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Emergency contact</dt>
              <dd className="text-right text-ink">
                {medical.emergencyContactName ? (
                  <span>
                    {medical.emergencyContactName}
                    {medical.emergencyContactRelation ? ` (${medical.emergencyContactRelation})` : ''}
                    {medical.emergencyContactPhone ? ` · ${formatPhone(medical.emergencyContactPhone)}` : ''}
                  </span>
                ) : (
                  <span className="text-ink-secondary">Uses primary guardian</span>
                )}
              </dd>
            </div>
            {medical.updatedAt && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-secondary">Last updated</dt>
                <dd className="tabular text-right text-meta text-ink-secondary">
                  {formatDateTime(medical.updatedAt)}
                </dd>
              </div>
            )}
          </dl>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          className="lg:col-span-6"
          title="Recent session attendance"
          titleId="profile-attendance-heading"
          description={
            player.attendanceRate === null
              ? 'No completed sessions recorded yet'
              : `${Math.round(player.attendanceRate * 100)}% attendance across recent completed sessions`
          }
        >
          {player.recentAttendance.length === 0 ? (
            <EmptyState title="No recent sessions" description="Attendance history will appear after sessions run." />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {player.recentAttendance.map((entry) => {
                const badge =
                  entry.status === 'unmarked'
                    ? { label: 'Unmarked', tone: 'neutral' as const }
                    : attendanceStatusMeta[entry.status];
                return (
                  <li key={entry.sessionId} className="flex items-center justify-between gap-3 px-5 py-3">
                    <Link
                      to={`/attendance?date=${entry.date}&session=${entry.sessionId}`}
                      className="tabular text-table font-medium text-ink hover:text-accent-ink hover:underline"
                    >
                      {formatShortDateYear(entry.date)}
                    </Link>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          className="lg:col-span-6"
          title="Squad & batch history"
          titleId="profile-enrollment-heading"
          description="Chronological record of squad and batch placements"
        >
          {enrollmentHistory.length === 0 ? (
            <EmptyState title="No enrollment records" description="Placement history is recorded as players join or move squads." />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {enrollmentHistory.map((item) => (
                <li key={item.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-table font-medium text-ink">
                      {item.squadName} <span className="font-normal text-ink-secondary">({item.ageGroup})</span>
                    </p>
                    {item.effectiveTo === null && <Badge tone="success" dot={false}>Current</Badge>}
                  </div>
                  <p className="mt-0.5 text-meta text-ink-secondary">{item.batchName}</p>
                  <p className="tabular mt-1 text-meta text-ink-secondary">
                    {formatShortDateYear(item.effectiveFrom)} →{' '}
                    {item.effectiveTo ? formatShortDateYear(item.effectiveTo) : 'Present'}
                    {item.changeReason ? ` · ${item.changeReason}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {role === 'admin' && refRes.data && (
        <TransferSquadDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          player={player}
          squads={refRes.data.squads}
          batches={refRes.data.batches}
          onTransferred={reload}
        />
      )}

      {role === 'admin' && medicalDialogOpen && (
        <MedicalProfileDialog
          key={medical?.updatedAt ?? 'new'}
          open={medicalDialogOpen}
          onOpenChange={setMedicalDialogOpen}
          studentId={player.id}
          playerName={player.fullName}
          initial={medical}
          onSaved={(saved) => setMedical(saved)}
        />
      )}

      {role === 'admin' && (
        <ConfirmDialog
          open={archiveOpen}
          onOpenChange={setArchiveOpen}
          title={`Archive ${player.fullName}?`}
          description="This marks the player inactive and removes them from active roll calls while preserving all attendance, consent and fee payment history."
          confirmLabel="Archive player"
          cancelLabel="Keep active"
          tone="danger"
          pending={archiving}
          onConfirm={() => void handleArchive()}
        />
      )}
    </div>
  );
}
