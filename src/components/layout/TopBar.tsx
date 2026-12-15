import { useLocation } from 'react-router';
import { ChevronsUpDown, Menu as MenuIcon } from 'lucide-react';
import { findNavItem } from '@/app/navigation';
import { useSession } from '@/app/session';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/Button';
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/Menu';
import { useToast } from '@/components/ui/Toast';
import type { Role } from '@/types/domain';

export function TopBar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { user, role, switchRole } = useSession();
  const { pathname } = useLocation();
  const toast = useToast();

  const currentNav = findNavItem(pathname);
  const sectionLabel = pathname.startsWith('/players/') ? 'Player profile' : (currentNav?.label ?? 'Football Academy');

  function handleRoleChange(nextValue: string) {
    const nextRole: Role = nextValue === 'coach' ? 'coach' : 'admin';
    if (nextRole === role) return;
    switchRole(nextRole);
    toast.notify({
      tone: 'info',
      title: nextRole === 'admin' ? 'Switched to Admin view' : 'Switched to Coach view',
      description:
        nextRole === 'admin'
          ? 'Signed in as Priya Raghavan · Full academy access.'
          : 'Signed in as Karthik Subramanian · U14 Academy A & U16 Academy.',
    });
  }

  return (
    <header className="sticky top-0 z-[var(--z-sticky)] h-[var(--spacing-topbar)] border-b border-line-subtle bg-surface">
      <div className="mx-auto flex h-full max-w-[var(--container-content)] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <IconButton
            label="Open navigation menu"
            icon={<MenuIcon className="size-5" aria-hidden="true" />}
            onClick={onOpenMobileNav}
            className="lg:hidden"
          />
          <span className="truncate text-table font-medium text-ink">{sectionLabel}</span>
          <span className="hidden sm:inline-flex">
            <Badge tone="neutral" dot={false}>
              Sample data
            </Badge>
          </span>
        </div>

        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={`Switch account or role. Currently ${user.name} (${role === 'admin' ? 'Admin' : 'Coach'})`}
              className="flex min-h-9 max-w-[14rem] items-center gap-2.5 rounded-control px-2 py-1 text-left transition-colors duration-150 hover:bg-fill sm:max-w-xs"
            >
              <Avatar name={user.name} size="sm" />
              <span className="hidden min-w-0 sm:block">
                <span className="block truncate text-label font-medium text-ink">{user.name}</span>
                <span className="block truncate text-meta text-ink-secondary">
                  {role === 'admin' ? 'Administrator' : 'Head Coach'}
                </span>
              </span>
              <span className="text-label font-medium text-ink sm:hidden">
                {role === 'admin' ? 'Admin' : 'Coach'}
              </span>
              <ChevronsUpDown className="size-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
            </button>
          </MenuTrigger>
          <MenuContent align="end" className="w-72">
            <MenuLabel>Preview role</MenuLabel>
            <MenuRadioGroup value={role} onValueChange={handleRoleChange}>
              <MenuRadioItem value="admin" description="Priya Raghavan · Full academy access">
                Admin
              </MenuRadioItem>
              <MenuRadioItem value="coach" description="Karthik Subramanian · U14 Academy A, U16 Academy">
                Coach
              </MenuRadioItem>
            </MenuRadioGroup>
            <MenuSeparator />
            <div className="px-2.5 py-1.5 text-meta text-ink-secondary">
              Role preview switches visible navigation and squad scope locally.
            </div>
          </MenuContent>
        </Menu>
      </div>
    </header>
  );
}
