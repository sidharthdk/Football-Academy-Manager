import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Role, StaffMember } from '@/types/domain';
import { reference } from '@/data/store';

/**
 * Current-user context. Until authentication exists, the signed-in user is a
 * demo account and can be switched between Admin and Coach from the user
 * menu so both experiences can be reviewed.
 */

const DEMO_USERS: Record<Role, string> = { admin: 'stf-01', coach: 'stf-03' };
const STORAGE_KEY = 'fam:demo-role';

interface SessionContextValue {
  user: StaffMember;
  role: Role;
  switchRole: (role: Role) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function readStoredRole(): Role {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'coach' ? 'coach' : 'admin';
  } catch {
    return 'admin';
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>(readStoredRole);

  const switchRole = useCallback((next: Role) => {
    setRole(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable — keep in memory */
    }
  }, []);

  const value = useMemo<SessionContextValue>(() => {
    const user = reference.staff.find((s) => s.id === DEMO_USERS[role]);
    if (!user) throw new Error(`Demo user for role ${role} is missing`);
    return { user, role, switchRole };
  }, [role, switchRole]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
