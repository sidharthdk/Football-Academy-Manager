import { useCallback, type ReactNode } from 'react';
import { ClerkProvider, useAuth } from '@clerk/clerk-react';
import { setAccessTokenGetter } from '@/data/http';
import { SessionLoadingScreen, SignInPage } from '@/pages/SignInPage';

function ClerkInnerBridge({
  renderAuthenticated,
}: {
  renderAuthenticated: (args: {
    tokenProvider: () => Promise<string | null>;
    onSignOut: () => Promise<void>;
  }) => ReactNode;
}) {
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

  return <>{renderAuthenticated({ tokenProvider, onSignOut: handleSignOut })}</>;
}

export default function ClerkSessionProvider({
  publishableKey,
  renderAuthenticated,
}: {
  publishableKey: string;
  renderAuthenticated: (args: {
    tokenProvider: () => Promise<string | null>;
    onSignOut: () => Promise<void>;
  }) => ReactNode;
}) {
  return (
    <ClerkProvider publishableKey={publishableKey}>
      <ClerkInnerBridge renderAuthenticated={renderAuthenticated} />
    </ClerkProvider>
  );
}
