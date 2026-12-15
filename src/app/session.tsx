import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ClerkProvider, useAuth } from '@clerk/clerk-react';
import { ApiError, getCurrentUser } from '@/data/api';
import { setAccessTokenGetter } from '@/data/http';
import { SessionLoadingScreen, SessionStatusScreen, SignInPage } from '@/pages/SignInPage';
import type { Role, StaffMember } from '@/types/domain';

export type AuthMode = 'clerk' | 'dev-local';

interface SessionContextValue {
  user: StaffMember;
  role: Role;
  authMode: AuthMode;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const DEV_STORAGE_KEY = 'fam:dev-clerk-id';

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
        setState({
          status: 'error',
          error: err instanceof Error ? err : new Error(String(err)),
        });
      },
    );

    return () => controller.abort();
  }, [tokenProvider, reloadNonce]);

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

function ClerkSessionBridge({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();

  const tokenProvider = useCallback(async () => {
    return getToken();
  }, [getToken]);

  const handleSignOut = useCallback(async () => {
    setAccessTokenGetter(null);
    await signOut();
  }, [signOut]);

  if (!isLoaded) {
    return <SessionLoadingScreen />;
  }

  if (!isSignedIn) {
    return <SignInPage mode="clerk" />;
  }

  return (
    <AuthenticatedProfileGate
      authMode="clerk"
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

  if (publishableKey) {
    return (
      <ClerkProvider publishableKey={publishableKey}>
        <ClerkSessionBridge>{children}</ClerkSessionBridge>
      </ClerkProvider>
    );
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
