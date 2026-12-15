import { Link, useSearchParams } from 'react-router';
import { Phone, Plus, Users } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, listPlayers, visibleSquadIds } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { ageOn, formatNumber, formatPhone, phoneHref, pluralise } from '@/lib/format';
import { playerStatusMeta, registrationStatusMeta } from '@/lib/status';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { AddPlayerDialog } from '@/features/players/AddPlayerDialog';
import { PlayerFilters, type PlayerFilterState } from '@/features/players/PlayerFilters';
import type { AgeGroup, PlayerStatus } from '@/types/domain';

const PAGE_SIZE = 20;

export function PlayersPage() {
  const { user, role } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();

  const scope = visibleSquadIds(user);
  const scopeKey = scope ? Array.from(scope).sort().join(',') : 'all';

  const playersRes = useResource(`players:${scopeKey}`, (signal) => listPlayers({ squadIds: scope }, signal));
  const refRes = useResource('reference', (signal) => getReferenceData(signal));

  const filters: PlayerFilterState = {
    q: searchParams.get('q') ?? '',
    ageGroup: (searchParams.get('ageGroup') as AgeGroup | null) ?? 'all',
    squad: searchParams.get('squad') ?? 'all',
    batch: searchParams.get('batch') ?? 'all',
    status: (searchParams.get('status') as PlayerStatus | null) ?? 'all',
  };
  const requestedPage = Math.max(1, Number(searchParams.get('page')) || 1);
  const addDialogOpen = role === 'admin' && searchParams.get('new') === '1';

  function updateParams(patch: Partial<Record<string, string | null>>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  }

  function handleFilterChange(patch: Partial<PlayerFilterState>) {
    updateParams({
      q: patch.q !== undefined ? (patch.q.trim() === '' && patch.q === '' ? null : patch.q) : undefined,
      ageGroup: patch.ageGroup,
      squad: patch.squad,
      batch: patch.batch,
      status: patch.status,
      page: null,
    });
  }

  function clearFilters() {
    const next = new URLSearchParams(searchParams);
    ['q', 'ageGroup', 'squad', 'batch', 'status', 'page'].forEach((k) => next.delete(k));
    setSearchParams(next, { replace: true });
  }

  function setDialogOpen(open: boolean) {
    updateParams({ new: open ? '1' : null });
  }

  const allPlayers = playersRes.data ?? [];
  const qLower = filters.q.trim().toLowerCase();
  const filtered = allPlayers.filter((p) => {
    if (filters.ageGroup !== 'all' && p.ageGroup !== filters.ageGroup) return false;
    if (filters.squad !== 'all' && p.squadId !== filters.squad) return false;
    if (filters.batch !== 'all' && p.batchId !== filters.batch) return false;
    if (filters.status !== 'all' && p.status !== filters.status) return false;
    if (qLower) {
      const hay = `${p.fullName} ${p.guardian.name} ${p.guardian.phone} ${p.squadName} ${p.batchName}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagePlayers = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  const scopedSquads = (refRes.data?.squads ?? []).filter((s) => !scope || scope.has(s.id));
  const batches = refRes.data?.batches ?? [];

  const isFiltered =
    filters.q.trim() !== '' ||
    filters.ageGroup !== 'all' ||
    filters.squad !== 'all' ||
    filters.batch !== 'all' ||
    filters.status !== 'all';

  return (
    <div>
      <PageHeader
        title="Players & Squads"
        description={
          playersRes.status === 'success'
            ? role === 'coach'
              ? `${pluralise(allPlayers.length, 'player')} across your assigned squads`
              : `${pluralise(allPlayers.length, 'registered player')} across ${scopedSquads.length || 12} squads`
            : 'Player directory, squads, batches and guardian contacts'
        }
        actions={
          role === 'admin' && (
            <Button
              variant="primary"
              icon={<Plus className="size-4" aria-hidden="true" />}
              onClick={() => setDialogOpen(true)}
            >
              Add player
            </Button>
          )
        }
      />

      <Panel>
        <PlayerFilters
          filters={filters}
          onChange={handleFilterChange}
          onClear={clearFilters}
          squads={scopedSquads}
          batches={batches}
          totalCount={allPlayers.length}
          filteredCount={filtered.length}
          showingFrom={filtered.length === 0 ? 0 : startIndex + 1}
          showingTo={startIndex + pagePlayers.length}
        />

        {playersRes.status === 'loading' ? (
          <SkeletonRows rows={8} label="Loading player directory" />
        ) : playersRes.status === 'error' ? (
          <ErrorState title="Could not load players" error={playersRes.error} onRetry={playersRes.reload} />
        ) : filtered.length === 0 ? (
          isFiltered ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="No players match your filters"
              description={
                filters.q.trim()
                  ? `No players matched "${filters.q.trim()}" with the current filters.`
                  : 'Try broadening your age group, squad, batch or status filters.'
              }
              action={<Button onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              icon={<Users className="size-5" />}
              title="No players in this roster yet"
              description={
                role === 'admin'
                  ? 'Add your first player to assign them to a squad and training batch.'
                  : 'No players are currently assigned to your squads.'
              }
              action={
                role === 'admin' && (
                  <Button variant="primary" onClick={() => setDialogOpen(true)}>
                    Add player
                  </Button>
                )
              }
            />
          )
        ) : (
          <>
            {/* Desktop & tablet table */}
            <div className="hidden md:block">
              <Table caption="Academy player directory">
                <THead>
                  <TR>
                    <TH>Player</TH>
                    <TH>Age group</TH>
                    <TH>Squad & batch</TH>
                    <TH>Guardian</TH>
                    <TH>Registration</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Profile</TH>
                  </TR>
                </THead>
                <TBody>
                  {pagePlayers.map((player) => {
                    const regMeta = registrationStatusMeta[player.registrationStatus];
                    const stMeta = playerStatusMeta[player.status];
                    return (
                      <TR key={player.id} className="hover:bg-surface-muted">
                        <TD>
                          <div className="flex items-center gap-3">
                            <Avatar name={player.fullName} src={player.photoUrl} size="md" />
                            <div className="min-w-0">
                              <Link
                                to={`/players/${player.id}`}
                                className="block truncate font-medium text-ink hover:text-accent-ink hover:underline"
                              >
                                {player.fullName}
                              </Link>
                              <p className="tabular text-meta text-ink-secondary">
                                {ageOn(player.dateOfBirth)} yrs
                                {player.preferredPosition ? ` · ${player.preferredPosition}` : ''}
                              </p>
                            </div>
                          </div>
                        </TD>
                        <TD className="whitespace-nowrap font-medium text-ink">{player.ageGroup}</TD>
                        <TD>
                          <p className="text-table text-ink">{player.squadName}</p>
                          <p className="text-meta text-ink-secondary">{player.batchName}</p>
                        </TD>
                        <TD>
                          <p className="text-table text-ink">
                            {player.guardian.name}{' '}
                            <span className="text-meta text-ink-secondary">({player.guardian.relation})</span>
                          </p>
                          <a
                            href={phoneHref(player.guardian.phone)}
                            className="tabular inline-flex items-center gap-1 text-meta text-ink-secondary hover:text-accent-ink hover:underline"
                          >
                            <Phone className="size-3" aria-hidden="true" />
                            {formatPhone(player.guardian.phone)}
                          </a>
                        </TD>
                        <TD>
                          <Badge tone={regMeta.tone}>{regMeta.label}</Badge>
                        </TD>
                        <TD>
                          <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                        </TD>
                        <TD className="text-right">
                          <Link
                            to={`/players/${player.id}`}
                            aria-label={`View profile for ${player.fullName}`}
                            className="inline-flex h-8 items-center rounded-control px-2.5 text-label font-medium text-accent-ink hover:bg-accent-subtle"
                          >
                            View
                          </Link>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>

            {/* Mobile card list (zero horizontal scroll at 375px) */}
            <ul className="divide-y divide-line-subtle md:hidden">
              {pagePlayers.map((player) => {
                const regMeta = registrationStatusMeta[player.registrationStatus];
                const stMeta = playerStatusMeta[player.status];
                return (
                  <li key={player.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={player.fullName} src={player.photoUrl} size="md" />
                        <div className="min-w-0">
                          <Link
                            to={`/players/${player.id}`}
                            className="block truncate text-body font-medium text-ink hover:text-accent-ink"
                          >
                            {player.fullName}
                          </Link>
                          <p className="tabular text-meta text-ink-secondary">
                            {player.ageGroup} · {player.squadName}
                          </p>
                        </div>
                      </div>
                      <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-meta text-ink-secondary">
                      <span>{player.batchName}</span>
                      <Badge tone={regMeta.tone}>{regMeta.label}</Badge>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line-subtle pt-2.5 text-meta">
                      <span className="truncate text-ink-secondary">
                        {player.guardian.name} ({player.guardian.relation})
                      </span>
                      <a
                        href={phoneHref(player.guardian.phone)}
                        className="tabular inline-flex shrink-0 items-center gap-1 font-medium text-accent-ink"
                      >
                        <Phone className="size-3" aria-hidden="true" />
                        {formatPhone(player.guardian.phone)}
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-3 border-t border-line-subtle px-4 py-3 sm:px-5">
                <p className="tabular text-meta text-ink-secondary">
                  Page {formatNumber(currentPage)} of {formatNumber(totalPages)}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => updateParams({ page: currentPage - 1 <= 1 ? null : String(currentPage - 1) })}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => updateParams({ page: String(currentPage + 1) })}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Panel>

      {role === 'admin' && (
        <AddPlayerDialog
          open={addDialogOpen}
          onOpenChange={setDialogOpen}
          squads={scopedSquads}
          batches={batches}
          onCreated={(created) => {
            playersRes.mutate(
              [created, ...allPlayers].sort((a, b) => a.fullName.localeCompare(b.fullName)),
            );
          }}
        />
      )}
    </div>
  );
}
