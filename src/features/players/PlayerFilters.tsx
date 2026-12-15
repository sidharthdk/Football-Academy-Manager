import { Button } from '@/components/ui/Button';
import { Select, type SelectOption } from '@/components/ui/Select';
import { SearchInput } from '@/components/ui/TextField';
import { formatNumber } from '@/lib/format';
import type { AgeGroup, Batch, PlayerStatus, Squad } from '@/types/domain';

const AGE_GROUPS: AgeGroup[] = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18'];

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'trial', label: 'On trial' },
  { value: 'on-hold', label: 'On hold' },
  { value: 'inactive', label: 'Inactive' },
];

export interface PlayerFilterState {
  q: string;
  ageGroup: AgeGroup | 'all';
  squad: string;
  batch: string;
  status: PlayerStatus | 'all';
}

export function PlayerFilters({
  filters,
  onChange,
  onClear,
  squads,
  batches,
  totalCount,
  showingFrom,
  showingTo,
  isLoading,
}: {
  filters: PlayerFilterState;
  onChange: (patch: Partial<PlayerFilterState>) => void;
  onClear: () => void;
  squads: Squad[];
  batches: Batch[];
  totalCount: number;
  showingFrom: number;
  showingTo: number;
  isLoading?: boolean;
}) {
  const hasFilters =
    filters.q.trim() !== '' ||
    filters.ageGroup !== 'all' ||
    filters.squad !== 'all' ||
    filters.batch !== 'all' ||
    filters.status !== 'all';

  const ageOptions: SelectOption[] = [
    { value: 'all', label: 'All ages' },
    ...AGE_GROUPS.map((g) => ({ value: g, label: g })),
  ];
  const squadOptions: SelectOption[] = [
    { value: 'all', label: 'All squads' },
    ...squads.map((s) => ({ value: s.id, label: s.name })),
  ];
  const batchOptions: SelectOption[] = [
    { value: 'all', label: 'All batches' },
    ...batches.map((b) => ({ value: b.id, label: b.name })),
  ];

  return (
    <div className="space-y-3 border-b border-line-subtle p-4 sm:px-5">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <SearchInput
          label="Search players, code, guardians, phone or squad"
          placeholder="Search name, code, guardian, phone…"
          value={filters.q}
          onValueChange={(q) => onChange({ q })}
          className="flex-1 lg:max-w-sm"
        />

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Select
            label="Filter by age group"
            hideLabel
            inlineLabel="Age"
            width="auto"
            value={filters.ageGroup}
            onValueChange={(v) => onChange({ ageGroup: v as AgeGroup | 'all' })}
            options={ageOptions}
          />
          <Select
            label="Filter by squad"
            hideLabel
            inlineLabel="Squad"
            width="auto"
            value={filters.squad}
            onValueChange={(squad) => onChange({ squad })}
            options={squadOptions}
          />
          <Select
            label="Filter by batch"
            hideLabel
            inlineLabel="Batch"
            width="auto"
            value={filters.batch}
            onValueChange={(batch) => onChange({ batch })}
            options={batchOptions}
          />
          <Select
            label="Filter by status"
            hideLabel
            inlineLabel="Status"
            width="auto"
            value={filters.status}
            onValueChange={(v) => onChange({ status: v as PlayerStatus | 'all' })}
            options={STATUS_OPTIONS}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-ink-secondary">
        <p className="tabular">
          {isLoading
            ? 'Loading players…'
            : totalCount === 0
              ? hasFilters
                ? '0 matching players'
                : '0 players'
              : `Showing ${formatNumber(showingFrom)}–${formatNumber(showingTo)} of ${formatNumber(totalCount)} ${
                  hasFilters ? 'matching players' : 'players'
                }`}
        </p>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            Clear filters
          </Button>
        )}
      </div>
    </div>
  );
}
