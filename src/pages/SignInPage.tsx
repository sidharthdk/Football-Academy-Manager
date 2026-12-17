import { Suspense, lazy, useState, type FormEvent } from 'react';
import { ArrowRight, ClipboardCheck, LoaderCircle, LogOut, ShieldAlert, TrendingUp, Trophy } from 'lucide-react';
import type { DemoAccountId } from '@/data/api';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { ClubRibbon, ClubShieldCrest } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '@/components/ui/States';
import { TextField } from '@/components/ui/TextField';

const LazyClerkSignInBox = lazy(() => import('./ClerkSignInBox'));

const PRESET_ACCOUNTS = [
  {
    accountId: 'stf-01' as DemoAccountId,
    clerkId: 'dev_clerk_stf-01',
    name: 'Priya Raghavan',
    subtitle: 'Administrator · Full academy access',
    roleLabel: 'Admin',
  },
  {
    accountId: 'stf-03' as DemoAccountId,
    clerkId: 'dev_clerk_stf-03',
    name: 'Karthik Subramanian',
    subtitle: 'Head Coach · U14 Academy A, U16 Academy',
    roleLabel: 'Coach',
  },
  {
    accountId: 'stf-04' as DemoAccountId,
    clerkId: 'dev_clerk_stf-04',
    name: 'Divya Krishnan',
    subtitle: 'Head Coach · U12 Girls, U14 Girls',
    roleLabel: 'Coach',
  },
] as const;

const SHOWCASE_HIGHLIGHTS = [
  {
    title: 'Squads & pitch registers',
    description: 'Fast attendance marking across U8 to U18 batches and training grounds.',
    icon: ClipboardCheck,
  },
  {
    title: 'Player development',
    description: 'Term evaluations covering technical, tactical, physical and attitude pillars.',
    icon: TrendingUp,
  },
  {
    title: 'Tournaments & consents',
    description: 'Match schedules, kit checklists and verified parent approvals.',
    icon: Trophy,
  },
] as const;

function MatchdayShowcasePanel() {
  return (
    <aside
      aria-label="Academy highlights"
      style={{ backgroundImage: 'linear-gradient(155deg, #3A97CF 0%, #2478AB 48%, #154C70 100%)' }}
      className="relative flex flex-col justify-between overflow-hidden px-4 py-6 text-white sm:px-8 sm:py-8 lg:col-span-6 lg:px-9 lg:py-10 xl:col-span-5"
    >
      {/* Subtle diagonal kit-collar trim along bottom-right corner */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -bottom-6 flex h-24 w-48 -rotate-12 flex-col justify-end gap-1 opacity-85"
      >
        <span className="h-1.5 w-full bg-brand-sky" />
        <span className="h-1.5 w-full bg-brand-gold" />
        <span className="h-2 w-full bg-brand-amber" />
      </div>

      <div className="apple-glass-panel relative z-10 my-auto rounded-[24px] p-5 sm:p-7 lg:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <ClubShieldCrest size="lg" />
          <span className="apple-glass-pill inline-flex items-center rounded-pill px-3 py-1 text-meta font-medium text-white">
            Chennai Operations · Staff Portal
          </span>
        </div>

        <h1 className="apple-glass-vibrancy-title mt-5 text-[1.75rem] font-bold text-white sm:text-[2.05rem] xl:text-[2.25rem]">
          Football Academy Manager
        </h1>
        <div className="mt-3 h-1 w-14 rounded-pill bg-brand-amber" aria-hidden="true" />
        <p className="apple-glass-vibrancy-body mt-3.5 max-w-md text-table font-medium leading-relaxed text-white/95 sm:text-body">
          Daily training registers, squad progression, guardian consents and matchday readiness for Chennai academy
          staff.
        </p>

        <div className="mt-6 hidden gap-2.5 border-t border-white/20 pt-6 lg:grid">
          {SHOWCASE_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="apple-glass-recessed flex items-start gap-3.5 rounded-[14px] px-4 py-3"
              >
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control bg-brand-amber/22 text-brand-gold ring-1 ring-brand-gold/45">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-label font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-meta text-white/85">{item.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 hidden items-center justify-between border-t border-white/15 pt-4 text-meta text-white/80 lg:flex">
        <span>Admin &amp; Coach Portal</span>
        <div className="flex items-center gap-2" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-brand-blue ring-1 ring-white/40" />
          <span className="size-2.5 rounded-full bg-brand-sky ring-1 ring-white/40" />
          <span className="size-2.5 rounded-full bg-brand-gold ring-1 ring-white/40" />
          <span className="size-2.5 rounded-full bg-brand-amber ring-1 ring-white/40" />
        </div>
      </div>
    </aside>
  );
}

function AcademyAuthHeader() {
  return (
    <div className="mb-6 flex flex-col items-center text-center">
      <ClubShieldCrest size="lg" className="mb-3" />
      <h1 className="text-title text-ink">Football Academy Manager</h1>
      <p className="mt-1 text-table text-ink-secondary">Chennai Operations · Staff Portal</p>
    </div>
  );
}

export function SignInPage({
  mode,
  onDevSignIn,
  onDemoSignIn,
  demoPendingId,
  demoError,
}: {
  mode: 'clerk' | 'staging-demo' | 'dev-local';
  onDevSignIn?: (clerkId: string) => void;
  onDemoSignIn?: (accountId: DemoAccountId) => void | Promise<void>;
  demoPendingId?: DemoAccountId | null;
  demoError?: string | null;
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

  const isStagingDemo = mode === 'staging-demo';

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink lg:grid lg:grid-cols-12">
      <ClubRibbon className="fixed inset-x-0 top-0 z-[var(--z-sticky)]" />

      <MatchdayShowcasePanel />

      <main className="relative flex flex-1 flex-col justify-center overflow-hidden bg-[#1d5430] px-6 py-10 sm:px-10 sm:py-12 lg:col-span-6 lg:px-14 xl:col-span-7">
        <img
          src="/images/login-pitch-grass.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(180deg, rgb(10 34 19 / 0.18) 0%, rgb(10 34 19 / 0.08) 50%, rgb(10 34 19 / 0.26) 100%)',
          }}
        />
        {/* Clean painted white outer pitch border line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3.5 rounded-[3px] border-2 border-white/85 shadow-[0_0_10px_rgb(255_255_255/0.22)] sm:inset-6 lg:inset-8"
        />

        <div className="relative z-10 mx-auto w-full max-w-md">
          {mode === 'clerk' ? (
            <div className="flex justify-center">
              <Suspense
                fallback={
                  <Panel className="w-full shadow-dialog" bodyClassName="p-6 space-y-3">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </Panel>
                }
              >
                <LazyClerkSignInBox />
              </Suspense>
            </div>
          ) : (
            <Panel className="shadow-dialog" bodyClassName="p-5 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-heading text-ink">
                    {isStagingDemo ? 'Demo sign in' : 'Sign in for local development'}
                  </h2>
                  <p className="mt-1 text-meta text-ink-secondary">
                    {isStagingDemo ? (
                      'Select a seeded demo account below to explore Football Academy Manager with fictional academy data.'
                    ) : (
                      <>
                        <code>VITE_CLERK_PUBLISHABLE_KEY</code> is not configured. Select a seeded D1 staff
                        account to verify server-side authorization locally.
                      </>
                    )}
                  </p>
                </div>
                <Badge tone="gold" dot={false}>
                  {isStagingDemo ? 'Demo environment' : 'Local dev'}
                </Badge>
              </div>

              {isStagingDemo && demoError && (
                <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-meta text-error-ink">
                  {demoError}
                </div>
              )}

              <div className="space-y-2" role="group" aria-label={isStagingDemo ? 'Demo staff accounts' : 'Seeded local staff accounts'}>
                {PRESET_ACCOUNTS.map((acct) => {
                  const isBusy = isStagingDemo && demoPendingId === acct.accountId;
                  const disabled = isStagingDemo && demoPendingId !== null;
                  return (
                    <button
                      key={acct.accountId}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        isStagingDemo
                          ? void onDemoSignIn?.(acct.accountId)
                          : onDevSignIn?.(acct.clerkId)
                      }
                      className="flex w-full items-center justify-between gap-3 rounded-control border border-line-subtle bg-surface px-3.5 py-3 text-left transition-colors duration-150 hover:border-brand-sky hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar
                          name={acct.name}
                          size="sm"
                          className={
                            acct.roleLabel === 'Admin'
                              ? 'bg-gold-subtle text-gold-ink ring-brand-gold/70'
                              : undefined
                          }
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-table font-medium text-ink">{acct.name}</span>
                            <Badge tone={acct.roleLabel === 'Admin' ? 'gold' : 'accent'} dot={false}>
                              {acct.roleLabel}
                            </Badge>
                          </div>
                          <p className="mt-0.5 truncate text-meta text-ink-secondary">{acct.subtitle}</p>
                        </div>
                      </div>
                      {isBusy ? (
                        <LoaderCircle className="size-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="size-4 shrink-0 text-ink-tertiary" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {isStagingDemo ? (
                <p className="border-t border-line-subtle pt-4 text-meta text-ink-secondary">
                  Public demonstration environment using fictional data only. Production deployments require verified
                  employee invitations via Clerk.
                </p>
              ) : (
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
              )}
            </Panel>
          )}
        </div>
      </main>
    </div>
  );
}

export function SessionLoadingScreen() {
  return (
    <div className="flex min-h-dvh flex-col justify-center bg-canvas px-4 py-10 text-ink">
      <ClubRibbon className="fixed inset-x-0 top-0 z-[var(--z-sticky)]" />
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
      <ClubRibbon className="fixed inset-x-0 top-0 z-[var(--z-sticky)]" />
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
