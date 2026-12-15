import { NAV_ITEMS, type NavKey } from '@/app/navigation';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { EmptyState } from '@/components/ui/States';

export function PlannedModulePage({ moduleKey }: { moduleKey: NavKey }) {
  const item = NAV_ITEMS.find((n) => n.key === moduleKey);
  const title = item?.label ?? 'Planned module';
  const Icon = item?.icon;

  return (
    <div>
      <PageHeader
        title={title}
        description={item?.summary}
        actions={<Badge tone="neutral">Planned milestone</Badge>}
      />

      <Panel title="Scheduled for a later milestone" titleId="planned-module-heading" bodyClassName="p-5">
        <p className="text-body text-ink-secondary">
          This workspace is part of the Football Academy Manager navigation structure and will be built in a follow-up phase
          after the core operations foundation.
        </p>

        {item?.plannedFeatures && item.plannedFeatures.length > 0 && (
          <div className="mt-4">
            <h3 className="text-label font-medium text-ink">Planned scope</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-table text-ink-secondary">
              {item.plannedFeatures.map((feat) => (
                <li key={feat}>{feat}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-4">
          <ButtonLink to="/" variant="primary" icon={Icon ? <Icon className="size-4" aria-hidden="true" /> : undefined}>
            Back to dashboard
          </ButtonLink>
          <ButtonLink to="/players">Players & Squads</ButtonLink>
          <ButtonLink to="/attendance">Attendance & Sessions</ButtonLink>
        </div>
      </Panel>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <Panel className="mt-4">
      <EmptyState
        title="Page not found"
        description="The link you followed does not match any screen in Football Academy Manager."
        action={
          <ButtonLink to="/" variant="primary">
            Return to dashboard
          </ButtonLink>
        }
      />
    </Panel>
  );
}
