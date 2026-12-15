import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Phone, Plus, Users } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, listPlayers } from '@/data/api';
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

  const urlQ = searchParams.get('q') ?? '';
  const ageGroup = (searchParams.get('ageGroup') as AgeGroup | null) ?? 'all';
  const squad = searchParams.get('squad') ?? 'all';
  const batch = searchParams.get('batch') ?? 'all';
  const status = (searchParams.get('status') as PlayerStatus | null) ?? 'all';
  const requestedPage = Math.max(1, Number(searchParams.get('page')) || 1);
  const addDialogOpen = role === 'admin' && searchParams.get('new') === '1';

  const [searchInput, setSearchInput] = useState(urlQ);

  // Debounce search query into URL searchParams so pagination resets cleanly without excessive API requests
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlQ) return;
    const timer = window.setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (trimmed) next.set('q', trimmed);
          else next.delete('q');
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlQ, setSearchParams]);

  const queryKey = [
    'players',
    user.id,
    urlQ,
    ageGroup,
    squad,
    batch,
    status,
    String(requestedPage),
  ].join(':');

  const playersRes = useResource(queryKey, (signal) =>
    listPlayers(
      {
        q: urlQ || undefined,
        ageGroup: ageGroup === 'all' ? undefined : ageGroup,
        squadId: squad === 'all' ? undefined : squad,
        batchId: batch === 'all' ? undefined : batch,
        status: status === 'all' ? undefined : status,
        page: requestedPage,
        limit: PAGE_SIZE,
      },
      signal,
    ),
  );
  const refRes = useResource(`reference:${user.id}`, (signal) => getReferenceData(signal));

  const filters: PlayerFilterState = {
    q: searchInput,
    ageGroup,
    squad,
    batch,
    status,
  };

  function updateParams(patch: Partial<Record<string, string | null>>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  }

  function handleFilterChange(patch: Partial<PlayerFilterState>) {
    if (patch.q !== undefined) {
      setSearchInput(patch.q);
      if (patch.q === '') {
        updateParams({ q: null, page: null });
      }
      return;
    }
    updateParams({
      ageGroup: patch.ageGroup,
      squad: patch.squad,
      batch: patch.batch,
      status: patch.status,
      page: null,
    });
  }

  function clearFilters() {
    setSearchInput('');
    const next = new URLSearchParams(searchParams);
    ['q', 'ageGroup', 'squad', 'batch', 'status', 'page'].forEach((k) => next.delete(k));
    setSearchParams(next, { replace: true });
  }

  function setDialogOpen(open: boolean) {
    updateParams({ new: open ? '1' : null });
  }

  const pagePlayers = playersRes.data?.items ?? [];
  const totalCount = playersRes.data?.total ?? 0;
  const pageSize = playersRes.data?.pageSize ?? PAGE_SIZE;
  const currentPage = playersRes.data?.page ?? requestedPage;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startIndex = totalCount === 0 ? 0 : (currentPage - 1) * pageSize;

  const scopedSquads = refRes.data?.squads ?? [];
  const batches = refRes.data?.batches ?? [];

  const isFiltered =
    urlQ !== '' ||
    ageGroup !== 'all' ||
    squad !== 'all' ||
    batch !== 'all' ||
    status !== 'all';

  return (
    <div>
      <PageHeader
        title="Players & Squads"
        description={
          playersRes.status === 'success'
            ? role === 'coach'
              ? `${pluralise(totalCount, 'player')} across your assigned squads`
              : `${pluralise(totalCount, 'registered player')}${isFiltered ? ' matching filters' : ` across ${scopedSquads.length || 12} squads`}`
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
          totalCount={totalCount}
          showingFrom={totalCount === 0 ? 0 : startIndex + 1}
          showingTo={startIndex + pagePlayers.length}
          isLoading={playersRes.status === 'loading'}
        />

        {playersRes.status === 'loading' ? (
          <SkeletonRows rows={8} label="Loading player directory" />
        ) : playersRes.status === 'error' ? (
          <ErrorState title="Could not load players" error={playersRes.error} onRetry={playersRes.reload} />
        ) : pagePlayers.length === 0 ? (
          isFiltered ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="No players match your filters"
              description={
                urlQ
                  ? `No players matched "${urlQ}" with the current filters.`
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
                                {player.academyCode ? `${player.academyCode} · ` : ''}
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
                          {player.guardian.phone && (
                            <a
                              href={phoneHref(player.guardian.phone)}
                              className="tabular inline-flex items-center gap-1 text-meta text-ink-secondary hover:text-accent-ink hover:underline"
                            >
                              <Phone className="size-3" aria-hidden="true" />
                              {formatPhone(player.guardian.phone)}
                            </a>
                          )}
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
                            {player.academyCode ? `${player.academyCode} · ` : ''}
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
                      {player.guardian.phone && (
                        <a
                          href={phoneHref(player.guardian.phone)}
                          className="tabular inline-flex shrink-0 items-center gap-1 font-medium text-accent-ink"
                        >
                          <Phone className="size-3" aria-hidden="true" />
                          {formatPhone(player.guardian.phone)}
                        </a>
                      )}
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
          onCreated={() => {
            playersRes.reload();
          }}
        />
      )}
    </div>
  );
}
