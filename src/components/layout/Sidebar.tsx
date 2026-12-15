import { NavLink } from 'react-router';
import { X } from 'lucide-react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { cn } from '@/lib/cn';
import { visibleNavItems } from '@/app/navigation';
import { useSession } from '@/app/session';
import type { Role } from '@/types/domain';

function SidebarBrand() {
  return (
    <div className="flex h-[var(--spacing-topbar)] shrink-0 items-center gap-2.5 border-b border-line-subtle px-4">
      <div
        className="flex size-8 shrink-0 items-center justify-center rounded-control bg-ink text-white"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5l3.5 2.5-1.3 4.2H9.8L8.5 10z" fill="currentColor" stroke="none" />
        </svg>
      </div>
      <div className="min-w-0" translate="no">
        <p className="truncate text-table font-semibold text-ink">Football Academy</p>
        <p className="truncate text-meta text-ink-secondary">Chennai Operations</p>
      </div>
    </div>
  );
}

function NavList({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const items = visibleNavItems(role);
  return (
    <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-3">
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.key}>
              <NavLink
                to={item.path}
                end={item.path === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-9 items-center justify-between gap-2.5 rounded-control px-2.5 py-2 text-table transition-[background-color,color] duration-150',
                    isActive
                      ? 'bg-accent-subtle font-medium text-accent-ink'
                      : item.implemented
                        ? 'text-ink-secondary hover:bg-fill hover:text-ink'
                        : 'text-ink-secondary/80 hover:bg-fill hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={cn('size-4 shrink-0', isActive ? 'text-accent-ink' : 'text-ink-tertiary')}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {!item.implemented && (
                      <span className="shrink-0 text-meta text-ink-tertiary">Soon</span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SidebarFooter({ role }: { role: Role }) {
  const { authMode } = useSession();
  return (
    <div className="border-t border-line-subtle px-4 py-3">
      <p className="text-meta text-ink-secondary">
        {role === 'admin' ? 'Admin access · All squads' : 'Coach access · Assigned squads'}
      </p>
      {authMode === 'dev-local' && (
        <p className="mt-0.5 text-meta text-ink-tertiary">Local development API</p>
      )}
    </div>
  );
}

export function DesktopSidebar({ role }: { role: Role }) {
  return (
    <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-[var(--z-sticky)] lg:flex lg:w-[var(--spacing-sidebar)] lg:flex-col lg:border-r lg:border-line-subtle lg:bg-surface">
      <SidebarBrand />
      <NavList role={role} />
      <SidebarFooter role={role} />
    </aside>
  );
}

export function MobileNavDrawer({
  role,
  open,
  onOpenChange,
}: {
  role: Role;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-ink/30 animate-fade-in lg:hidden" />
        <RadixDialog.Content
          aria-label="Primary navigation"
          className="fixed inset-y-0 left-0 z-[var(--z-dialog)] flex w-[17rem] max-w-[85vw] flex-col border-r border-line-subtle bg-surface shadow-dialog animate-slide-in focus:outline-none lg:hidden"
        >
          <RadixDialog.Title className="sr-only">Navigation menu</RadixDialog.Title>
          <RadixDialog.Description className="sr-only">
            Switch between Football Academy Manager sections.
          </RadixDialog.Description>
          <div className="flex h-[var(--spacing-topbar)] shrink-0 items-center justify-between border-b border-line-subtle pr-2">
            <div className="flex min-w-0 items-center gap-2.5 pl-4" translate="no">
              <div
                className="flex size-8 shrink-0 items-center justify-center rounded-control bg-ink text-white"
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <circle cx="12" cy="12" r="8.5" />
                  <path d="M12 7.5l3.5 2.5-1.3 4.2H9.8L8.5 10z" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="truncate text-table font-semibold text-ink">Football Academy</p>
                <p className="truncate text-meta text-ink-secondary">Chennai Operations</p>
              </div>
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label="Close navigation menu"
                className="flex size-9 shrink-0 items-center justify-center rounded-control text-ink-secondary hover:bg-fill hover:text-ink"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </RadixDialog.Close>
          </div>
          <NavList role={role} onNavigate={() => onOpenChange(false)} />
          <SidebarFooter role={role} />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
