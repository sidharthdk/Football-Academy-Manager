import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Pencil, Plus, TrendingUp } from 'lucide-react';
import { useSession } from '@/app/session';
import { getReferenceData, listAssessments } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatShortDateYear } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { AssessmentDialog } from '@/features/development/AssessmentDialog';
import type { PlayerAssessment } from '@/types/domain';

function ScorePill({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-line-subtle bg-surface-muted px-2 py-0.5 text-meta">
      <span className="text-ink-secondary">{label}</span>
      <span className="tabular font-semibold text-ink">{value ?? '—'}</span>
    </span>
  );
}

export function DevelopmentPage() {
  const { user } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const squadFilter = searchParams.get('squad') ?? 'all';
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PlayerAssessment | null>(null);

  const assessmentsRes = useResource(`assessments:${user.id}:${squadFilter}`, (signal) =>
    listAssessments({ squadId: squadFilter === 'all' ? undefined : squadFilter, limit: 50 }, signal),
  );
  const refRes = useResource(`reference:${user.id}`, (signal) => getReferenceData(signal));

  const assessments = assessmentsRes.data?.items ?? [];
  const squads = refRes.data?.squads ?? [];
  const squadOptions: SelectOption[] = [
    { value: 'all', label: 'All squads' },
    ...squads.map((s) => ({ value: s.id, label: s.name })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Player Development"
        description="Structured coach evaluations across technical, tactical, physical and attitude pillars."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            Add evaluation
          </Button>
        }
      />

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle p-4 sm:px-5">
          <p className="text-meta text-ink-secondary">
            {assessmentsRes.data ? `${assessmentsRes.data.total} evaluation(s)` : 'Loading evaluations…'}
          </p>
          <Select
            label="Filter by squad"
            hideLabel
            inlineLabel="Squad"
            width="auto"
            value={squadFilter}
            onValueChange={(v) => {
              const next = new URLSearchParams(searchParams);
              if (v === 'all') next.delete('squad');
              else next.set('squad', v);
              setSearchParams(next, { replace: true });
            }}
            options={squadOptions}
          />
        </div>

        {assessmentsRes.status === 'loading' ? (
          <SkeletonRows rows={5} label="Loading evaluations" />
        ) : assessmentsRes.status === 'error' ? (
          <ErrorState title="Could not load evaluations" error={assessmentsRes.error} onRetry={assessmentsRes.reload} />
        ) : assessments.length === 0 ? (
          <EmptyState
            icon={<TrendingUp className="size-5" />}
            title="No evaluations recorded yet"
            description="Record term evaluations for players in your squads to track development over time."
            action={
              <Button variant="primary" onClick={() => { setEditing(null); setDialogOpen(true); }}>
                Add evaluation
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Table caption="Player development evaluations">
                <THead>
                  <TR>
                    <TH>Player</TH>
                    <TH>Term & date</TH>
                    <TH>Scores (1–5)</TH>
                    <TH>Coach notes</TH>
                    <TH className="text-right">Edit</TH>
                  </TR>
                </THead>
                <TBody>
                  {assessments.map((a) => (
                    <TR key={a.id} className="hover:bg-surface-muted">
                      <TD>
                        <Link to={`/players/${a.studentId}`} className="font-medium text-ink hover:text-accent-ink hover:underline">
                          {a.playerName}
                        </Link>
                        <p className="text-meta text-ink-secondary">{a.squadName}</p>
                      </TD>
                      <TD>
                        <Badge tone="neutral" dot={false}>{a.termLabel}</Badge>
                        <p className="tabular mt-1 text-meta text-ink-secondary">{formatShortDateYear(a.assessedOn)}</p>
                      </TD>
                      <TD>
                        <div className="flex flex-wrap gap-1.5">
                          <ScorePill label="Tech" value={a.technicalScore} />
                          <ScorePill label="Tact" value={a.tacticalScore} />
                          <ScorePill label="Phys" value={a.physicalScore} />
                          <ScorePill label="Att" value={a.attitudeScore} />
                        </div>
                      </TD>
                      <TD className="max-w-xs">
                        {a.strengths && <p className="truncate text-table text-ink">{a.strengths}</p>}
                        {a.areasToImprove && <p className="truncate text-meta text-ink-secondary">Focus: {a.areasToImprove}</p>}
                        <p className="mt-0.5 text-meta text-ink-secondary">By {a.coachName}</p>
                      </TD>
                      <TD className="text-right">
                        <Button
                          size="sm"
                          icon={<Pencil className="size-3.5" aria-hidden="true" />}
                          aria-label={`Edit evaluation for ${a.playerName}`}
                          onClick={() => {
                            setEditing(a);
                            setDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>

            <ul className="divide-y divide-line-subtle md:hidden">
              {assessments.map((a) => (
                <li key={a.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-body font-medium text-ink">{a.playerName}</p>
                      <p className="text-meta text-ink-secondary">{a.squadName} · {a.termLabel}</p>
                    </div>
                    <Button size="sm" onClick={() => { setEditing(a); setDialogOpen(true); }}>Edit</Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <ScorePill label="Tech" value={a.technicalScore} />
                    <ScorePill label="Tact" value={a.tacticalScore} />
                    <ScorePill label="Phys" value={a.physicalScore} />
                    <ScorePill label="Att" value={a.attitudeScore} />
                  </div>
                  {a.strengths && <p className="text-table text-ink">{a.strengths}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      {dialogOpen && (
        <AssessmentDialog
          key={editing?.id ?? 'new'}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          editing={editing}
          onSaved={() => assessmentsRes.reload()}
        />
      )}
    </div>
  );
}
