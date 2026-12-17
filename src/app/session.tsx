import {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, createDemoSession, getCurrentUser, type DemoAccountId } from '@/data/api';
import { setAccessTokenGetter } from '@/data/http';
import { SessionLoadingScreen, SessionStatusScreen, SignInPage } from '@/pages/SignInPage';
import type { Role, StaffMember } from '@/types/domain';

const LazyClerkSessionProvider = lazy(() => import('./ClerkSessionBridge'));

export type AuthMode = 'clerk' | 'staging-demo' | 'dev-local';

interface SessionContextValue {
  user: StaffMember;
  role: Role;
  authMode: AuthMode;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const DEV_STORAGE_KEY = 'fam:dev-clerk-id';
const DEMO_STORAGE_KEY = 'fam:demo-session';

interface StoredDemoSession {
  token: string;
  expiresAt: string;
}

function readDevClerkId(): string | null {
  try {
    return window.sessionStorage.getItem(DEV_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeDevClerkId(id: string | null): void {
  try {
    if (id) window.sessionStorage.setItem(DEV_STORAGE_KEY, id);
    else window.sessionStorage.removeItem(DEV_STORAGE_KEY);
  } catch {
    /* sessionStorage unavailable */
  }
}

function readDemoSession(): StoredDemoSession | null {
  try {
    const raw = window.sessionStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDemoSession>;
    if (
      typeof parsed.token !== 'string' ||
      !parsed.token.startsWith('demo.') ||
      typeof parsed.expiresAt !== 'string'
    ) {
      return null;
    }
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
      return null;
    }
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function writeDemoSession(session: StoredDemoSession | null): void {
  try {
    if (session) window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    /* sessionStorage unavailable */
  }
}

interface ProfileLoadState {
  status: 'loading' | 'ready' | 'error';
  user?: StaffMember;
  error?: Error;
}

function AuthenticatedProfileGate({
  authMode,
  tokenProvider,
  onSignOut,
  children,
}: {
  authMode: AuthMode;
  tokenProvider: () => Promise<string | null>;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}) {
  const [state, setState] = useState<ProfileLoadState>({ status: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setAccessTokenGetter(tokenProvider);
    return () => setAccessTokenGetter(null);
  }, [tokenProvider]);

  useEffect(() => {
    const controller = new AbortController();
    setAccessTokenGetter(tokenProvider);

    getCurrentUser(controller.signal).then(
      (user) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', user });
        }
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        if (authMode === 'staging-demo' && err instanceof ApiError && err.status === 401) {
          void onSignOut();
          return;
        }
        setState({
          status: 'error',
          error: err instanceof Error ? err : new Error(String(err)),
        });
      },
    );

    return () => controller.abort();
  }, [authMode, onSignOut, tokenProvider, reloadNonce]);

  const refreshSession = useCallback(async () => {
    setReloadNonce((n) => n + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setState({ status: 'loading' });
    setReloadNonce((n) => n + 1);
  }, []);

  const handleSignOutClick = useCallback(() => {
    void onSignOut();
  }, [onSignOut]);

  if (state.status === 'loading') {
    return <SessionLoadingScreen />;
  }

  if (state.status === 'error' || !state.user) {
    const err = state.error;
    if (err instanceof ApiError) {
      if (err.code === 'ACCOUNT_NOT_PROVISIONED') {
        return <SessionStatusScreen variant="not-provisioned" onSignOut={handleSignOutClick} />;
      }
      if (err.code === 'ACCOUNT_DEACTIVATED') {
        return <SessionStatusScreen variant="deactivated" onSignOut={handleSignOutClick} />;
      }
      if (err.status === 401) {
        return (
          <SessionStatusScreen
            variant="error"
            error={err}
            onRetry={handleRetry}
            onSignOut={handleSignOutClick}
          />
        );
      }
    }
    return (
      <SessionStatusScreen
        variant="error"
        error={err}
        onRetry={handleRetry}
        onSignOut={handleSignOutClick}
      />
    );
  }

  const value: SessionContextValue = {
    user: state.user,
    role: state.user.role,
    authMode,
    signOut: onSignOut,
    refreshSession,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function StagingDemoSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredDemoSession | null>(readDemoSession);
  const [pendingId, setPendingId] = useState<DemoAccountId | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  const handleDemoSignIn = useCallback(async (accountId: DemoAccountId) => {
    setPendingId(accountId);
    setDemoError(null);
    try {
      const issued = await createDemoSession(accountId);
      const next: StoredDemoSession = { token: issued.token, expiresAt: issued.expiresAt };
      writeDemoSession(next);
      setSession(next);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Could not start demo session. Please try again.');
    } finally {
      setPendingId(null);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAccessTokenGetter(null);
    writeDemoSession(null);
    setSession(null);
  }, []);

  const tokenProvider = useMemo(
    () => async () => {
      const active = session;
      if (!active) return null;
      if (Date.parse(active.expiresAt) <= Date.now()) {
        writeDemoSession(null);
        setSession(null);
        return null;
      }
      return active.token;
    },
    [session],
  );

  if (!session) {
    return (
      <SignInPage
        mode="staging-demo"
        onDemoSignIn={handleDemoSignIn}
        demoPendingId={pendingId}
        demoError={demoError}
      />
    );
  }

  return (
    <AuthenticatedProfileGate
      key={session.token}
      authMode="staging-demo"
      tokenProvider={tokenProvider}
      onSignOut={handleSignOut}
    >
      {children}
    </AuthenticatedProfileGate>
  );
}

function DevLocalSessionProvider({ children }: { children: ReactNode }) {
  const [devClerkId, setDevClerkId] = useState<string | null>(readDevClerkId);

  const handleDevSignIn = useCallback((nextId: string) => {
    writeDevClerkId(nextId);
    setDevClerkId(nextId);
  }, []);

  const handleSignOut = useCallback(async () => {
    setAccessTokenGetter(null);
    writeDevClerkId(null);
    setDevClerkId(null);
  }, []);

  const tokenProvider = useMemo(
    () => async () => (devClerkId ? `dev:${devClerkId}` : null),
    [devClerkId],
  );

  if (!devClerkId) {
    return <SignInPage mode="dev-local" onDevSignIn={handleDevSignIn} />;
  }

  return (
    <AuthenticatedProfileGate
      key={devClerkId}
      authMode="dev-local"
      tokenProvider={tokenProvider}
      onSignOut={handleSignOut}
    >
      {children}
    </AuthenticatedProfileGate>
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim();
  const demoAuthEnabled = import.meta.env.VITE_DEMO_AUTH === 'true';

  if (publishableKey) {
    return (
      <Suspense fallback={<SessionLoadingScreen />}>
        <LazyClerkSessionProvider
          publishableKey={publishableKey}
          renderAuthenticated={({ tokenProvider, onSignOut }) => (
            <AuthenticatedProfileGate
              authMode="clerk"
              tokenProvider={tokenProvider}
              onSignOut={onSignOut}
            >
              {children}
            </AuthenticatedProfileGate>
          )}
        />
      </Suspense>
    );
  }

  if (demoAuthEnabled) {
    return <StagingDemoSessionProvider>{children}</StagingDemoSessionProvider>;
  }

  if (import.meta.env.DEV) {
    return <DevLocalSessionProvider>{children}</DevLocalSessionProvider>;
  }

  return <SessionStatusScreen variant="missing-config" />;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
