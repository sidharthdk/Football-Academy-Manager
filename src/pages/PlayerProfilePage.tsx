import { Link, useParams } from 'react-router';
import { ArrowLeft, Mail, Phone, ShieldAlert } from 'lucide-react';
import { useSession } from '@/app/session';
import { getPlayerProfile, visibleSquadIds } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { ageOn, formatPhone, formatShortDateYear, phoneHref } from '@/lib/format';
import { attendanceStatusMeta, playerStatusMeta, registrationStatusMeta } from '@/lib/status';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';

export function PlayerProfilePage() {
  const { playerId = '' } = useParams();
  const { user } = useSession();
  const scope = visibleSquadIds(user);

  const { status, data: player, error, reload } = useResource(`player:${playerId}`, (signal) =>
    getPlayerProfile(playerId, signal),
  );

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

  if (scope && !scope.has(player.squadId)) {
    return (
      <div>
        {backLink}
        <Panel>
          <EmptyState
            icon={<ShieldAlert className="size-5" />}
            title="Outside your assigned squads"
            description="In Coach view you can only open profiles for players in your assigned squads."
            action={<ButtonLink to="/players">Return to your squads</ButtonLink>}
          />
        </Panel>
      </div>
    );
  }

  const stMeta = playerStatusMeta[player.status];
  const regMeta = registrationStatusMeta[player.registrationStatus];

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
                  {player.ageGroup} · {player.squadName}
                  {player.preferredPosition ? ` · ${player.preferredPosition}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
              <Badge tone={regMeta.tone}>{regMeta.label}</Badge>
            </div>
          </div>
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

        <Panel className="lg:col-span-6" title="Guardian contact" titleId="profile-guardian-heading" bodyClassName="px-5 pb-5">
          <dl className="divide-y divide-line-subtle text-table">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Name</dt>
              <dd className="font-medium text-ink">{player.guardian.name}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Relation</dt>
              <dd className="text-ink">{player.guardian.relation}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Mobile</dt>
              <dd>
                <a
                  href={phoneHref(player.guardian.phone)}
                  className="tabular inline-flex items-center gap-1.5 font-medium text-accent-ink hover:underline"
                >
                  <Phone className="size-3.5" aria-hidden="true" />
                  {formatPhone(player.guardian.phone)}
                </a>
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-secondary">Email</dt>
              <dd className="min-w-0 truncate text-right">
                {player.guardian.email ? (
                  <a
                    href={`mailto:${player.guardian.email}`}
                    className="inline-flex items-center gap-1.5 text-accent-ink hover:underline"
                  >
                    <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{player.guardian.email}</span>
                  </a>
                ) : (
                  <span className="text-ink-secondary">Not provided</span>
                )}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <Panel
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
    </div>
  );
}
