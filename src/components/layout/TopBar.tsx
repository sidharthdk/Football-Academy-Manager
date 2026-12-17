import { useLocation, useNavigate } from 'react-router';
import { ChevronsUpDown, LogOut, Menu as MenuIcon } from 'lucide-react';
import { findNavItem } from '@/app/navigation';
import { useSession } from '@/app/session';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { ClubRibbon } from '@/components/ui/BrandMark';
import { IconButton } from '@/components/ui/Button';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/Menu';

export function TopBar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { user, role, authMode, signOut } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const currentNav = findNavItem(pathname);
  const sectionLabel = pathname.startsWith('/players/') ? 'Player profile' : (currentNav?.label ?? 'Football Academy');

  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-line-subtle bg-surface">
      <ClubRibbon />
      <div className="mx-auto flex h-[var(--spacing-topbar)] max-w-[var(--container-content)] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <IconButton
            label="Open navigation menu"
            icon={<MenuIcon className="size-5" aria-hidden="true" />}
            onClick={onOpenMobileNav}
            className="lg:hidden"
          />
          <span className="truncate text-table font-medium text-ink">{sectionLabel}</span>
          {authMode === 'dev-local' && (
            <span className="hidden sm:inline-flex">
              <Badge tone="gold" dot={false}>
                Local dev
              </Badge>
            </span>
          )}
          {authMode === 'staging-demo' && (
            <span className="hidden sm:inline-flex">
              <Badge tone="gold" dot={false}>
                Demo environment
              </Badge>
            </span>
          )}
        </div>

        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={`Account menu for ${user.name} (${role === 'admin' ? 'Admin' : 'Coach'})`}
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
            <MenuLabel>Signed in</MenuLabel>
            <div className="px-2.5 py-1.5">
              <p className="truncate text-table font-medium text-ink">{user.name}</p>
              <p className="truncate text-meta text-ink-secondary">{user.email}</p>
              <p className="mt-1 text-meta text-ink-secondary">
                {role === 'admin'
                  ? 'Administrator · Full academy access'
                  : `Head Coach · ${user.squadIds.length} assigned squad${user.squadIds.length === 1 ? '' : 's'}`}
              </p>
            </div>
            <MenuSeparator />
            <MenuItem
              icon={<LogOut className="size-4" aria-hidden="true" />}
              onSelect={() => {
                navigate('/', { replace: true });
                void signOut();
              }}
            >
              Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </header>
  );
}
