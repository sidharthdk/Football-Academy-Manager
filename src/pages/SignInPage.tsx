import { useState, type FormEvent } from 'react';
import { SignIn } from '@clerk/clerk-react';
import { ArrowRight, LogOut, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';
import { TextField } from '@/components/ui/TextField';

const DEV_ACCOUNTS = [
  {
    clerkId: 'dev_clerk_stf-01',
    name: 'Priya Raghavan',
    subtitle: 'Administrator · Full academy access',
    roleLabel: 'Admin',
  },
  {
    clerkId: 'dev_clerk_stf-03',
    name: 'Karthik Subramanian',
    subtitle: 'Head Coach · U14 Academy A, U16 Academy',
    roleLabel: 'Coach',
  },
  {
    clerkId: 'dev_clerk_stf-04',
    name: 'Divya Krishnan',
    subtitle: 'Head Coach · U12 Girls, U14 Girls',
    roleLabel: 'Coach',
  },
] as const;

function AcademyAuthHeader() {
  return (
    <div className="mb-6 flex flex-col items-center text-center">
      <div
        className="mb-3 flex size-11 items-center justify-center rounded-surface bg-ink text-white"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="size-5.5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5l3.5 2.5-1.3 4.2H9.8L8.5 10z" fill="currentColor" stroke="none" />
        </svg>
      </div>
      <h1 className="text-title text-ink">Football Academy Manager</h1>
      <p className="mt-1 text-table text-ink-secondary">Chennai Operations · Staff Portal</p>
    </div>
  );
}

export function SignInPage({
  mode,
  onDevSignIn,
}: {
  mode: 'clerk' | 'dev-local';
  onDevSignIn?: (clerkId: string) => void;
}) {
  const [customClerkId, setCustomClerkId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  function handleCustomSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = customClerkId.trim();
    if (!trimmed) {
      setFormError('Enter a development Clerk ID (for example dev_clerk_stf-01).');
      return;
    }
    if (!/^dev_clerk_[a-zA-Z0-9_-]+$/.test(trimmed)) {
      setFormError('Development IDs must match dev_clerk_<id>.');
      return;
    }
    setFormError(null);
    onDevSignIn?.(trimmed);
  }

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-canvas px-4 py-10 text-ink">
      <main className="mx-auto w-full max-w-md">
        <AcademyAuthHeader />

        {mode === 'clerk' ? (
          <div className="flex justify-center">
            <SignIn
              routing="hash"
              appearance={{
                variables: {
                  colorPrimary: '#0071E3',
                  colorText: '#1D1D1F',
                  colorTextSecondary: '#6E6E73',
                  colorBackground: '#FFFFFF',
                  colorInputBackground: '#FFFFFF',
                  colorInputText: '#1D1D1F',
                  borderRadius: '10px',
                  fontFamily:
                    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter Variable", sans-serif',
                },
                elements: {
                  rootBox: 'w-full flex justify-center',
                  card: 'shadow-none border border-[#E8E8ED] rounded-[12px] w-full',
                },
              }}
            />
          </div>
        ) : (
          <Panel bodyClassName="p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-heading text-ink">Sign in for local development</h2>
                <p className="mt-1 text-meta text-ink-secondary">
                  <code>VITE_CLERK_PUBLISHABLE_KEY</code> is not configured. Select a seeded D1 staff
                  account to verify server-side authorization locally.
                </p>
              </div>
              <Badge tone="accent" dot={false}>
                Local dev
              </Badge>
            </div>

            <div className="space-y-2" role="group" aria-label="Seeded local staff accounts">
              {DEV_ACCOUNTS.map((acct) => (
                <button
                  key={acct.clerkId}
                  type="button"
                  onClick={() => onDevSignIn?.(acct.clerkId)}
                  className="flex w-full items-center justify-between gap-3 rounded-control border border-line-subtle bg-surface px-3.5 py-3 text-left transition-colors duration-150 hover:border-line hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-table font-medium text-ink">{acct.name}</span>
                      <Badge tone={acct.roleLabel === 'Admin' ? 'accent' : 'neutral'} dot={false}>
                        {acct.roleLabel}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-meta text-ink-secondary">{acct.subtitle}</p>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-ink-tertiary" aria-hidden="true" />
                </button>
              ))}
            </div>

            <form onSubmit={handleCustomSubmit} noValidate className="space-y-3 border-t border-line-subtle pt-4">
              <TextField
                label="Or sign in with another dev Clerk ID"
                name="devClerkId"
                value={customClerkId}
                onChange={(e) => {
                  setCustomClerkId(e.target.value);
                  if (formError) setFormError(null);
                }}
                error={formError ?? undefined}
                placeholder="e.g. dev_clerk_stf-09"
                hint="Production builds require Clerk authentication and reject local dev tokens."
              />
              <Button type="submit" variant="primary" className="w-full">
                Continue to academy portal
              </Button>
            </form>
          </Panel>
        )}
      </main>
    </div>
  );
}

export function SessionLoadingScreen() {
  return (
    <div className="flex min-h-dvh flex-col justify-center bg-canvas px-4 py-10 text-ink">
      <main className="mx-auto w-full max-w-md">
        <AcademyAuthHeader />
        <Panel bodyClassName="p-6 space-y-4">
          <LoadingRegion label="Verifying your academy staff session">
            <div className="space-y-3">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-64" />
              <Skeleton className="h-10 w-full" />
            </div>
          </LoadingRegion>
        </Panel>
      </main>
    </div>
  );
}

export function SessionStatusScreen({
  variant,
  error,
  onRetry,
  onSignOut,
}: {
  variant: 'not-provisioned' | 'deactivated' | 'missing-config' | 'error';
  error?: Error;
  onRetry?: () => void;
  onSignOut?: () => void;
}) {
  return (
    <div className="flex min-h-dvh flex-col justify-center bg-canvas px-4 py-10 text-ink">
      <main className="mx-auto w-full max-w-md">
        <AcademyAuthHeader />
        <Panel>
          {variant === 'not-provisioned' ? (
            <EmptyState
              icon={<ShieldAlert className="size-5" />}
              title="Staff profile not provisioned"
              description="Your sign-in succeeded, but this account is not linked to an active Football Academy staff profile yet. Ask an academy administrator to invite your email."
              action={
                onSignOut && (
                  <Button onClick={onSignOut} icon={<LogOut className="size-4" aria-hidden="true" />}>
                    Sign out
                  </Button>
                )
              }
            />
          ) : variant === 'deactivated' ? (
            <EmptyState
              icon={<ShieldAlert className="size-5" />}
              title="Staff access deactivated"
              description="Your Football Academy staff access has been suspended. Contact an academy administrator if you believe this is an error."
              action={
                onSignOut && (
                  <Button onClick={onSignOut} icon={<LogOut className="size-4" aria-hidden="true" />}>
                    Sign out
                  </Button>
                )
              }
            />
          ) : variant === 'missing-config' ? (
            <EmptyState
              icon={<ShieldAlert className="size-5" />}
              title="Authentication configuration missing"
              description="VITE_CLERK_PUBLISHABLE_KEY is required in production builds. Configure the academy Clerk publishable key and redeploy."
            />
          ) : (
            <div>
              <ErrorState title="Could not verify your session" error={error} onRetry={onRetry} />
              {onSignOut && (
                <div className="border-t border-line-subtle px-6 py-3 text-center">
                  <Button variant="ghost" size="sm" onClick={onSignOut}>
                    Sign out
                  </Button>
                </div>
              )}
            </div>
          )}
        </Panel>
      </main>
    </div>
  );
}
