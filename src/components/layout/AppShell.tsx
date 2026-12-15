import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { ShieldAlert } from 'lucide-react';
import { canAccessPath } from '@/app/navigation';
import { useSession } from '@/app/session';
import { ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { EmptyState } from '@/components/ui/States';
import { DesktopSidebar, MobileNavDrawer } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { role } = useSession();
  const { pathname } = useLocation();
  const allowed = canAccessPath(role, pathname);

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-toast)] focus:rounded-control focus:bg-surface focus:px-3.5 focus:py-2 focus:text-table focus:font-medium focus:text-ink focus:shadow-float"
      >
        Skip to main content
      </a>

      <DesktopSidebar role={role} />
      <MobileNavDrawer role={role} open={mobileNavOpen} onOpenChange={setMobileNavOpen} />

      <div className="flex min-h-dvh flex-col lg:pl-[var(--spacing-sidebar)]">
        <TopBar onOpenMobileNav={() => setMobileNavOpen(true)} />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[var(--container-content)] flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {allowed ? (
            <Outlet />
          ) : (
            <Panel className="mt-4">
              <EmptyState
                icon={<ShieldAlert className="size-5" />}
                title="Restricted to academy administrators"
                description="Your current Coach view is limited to assigned squads, sessions, attendance and player profiles."
                action={
                  <ButtonLink to="/" variant="primary">
                    Go to dashboard
                  </ButtonLink>
                }
              />
            </Panel>
          )}
        </main>
      </div>
    </div>
  );
}
