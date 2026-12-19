import { useQuery } from '@apollo/client/react';
import type { ClinicSettings, Me } from '@clinic/contracts';
import { createContext, useContext, type ReactNode } from 'react';
import { SESSION_QUERY } from '@/graphql/operations';
import { errorMessage } from '@/lib/errors';
import type { AuthSession } from './auth';

interface Session {
  me: Me;
  clinic: ClinicSettings;
  isAdmin: boolean;
  auth: AuthSession;
}

const SessionContext = createContext<Session | null>(null);

/** Loads the signed-in staff member and clinic settings once, before any screen renders. */
export function SessionProvider({ auth, children }: { auth: AuthSession; children: ReactNode }) {
  const { data, error } = useQuery(SESSION_QUERY);
  if (error) {
    return (
      <div className="grid min-h-screen place-items-center p-8 text-center">
        <div className="grid max-w-sm gap-3">
          <h1 className="text-xl font-semibold">Clinic Desk can’t start</h1>
          <p className="text-muted-foreground">{errorMessage(error)}</p>
          <button className="text-primary underline" onClick={() => auth.logout()}>
            Sign out
          </button>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center text-muted-foreground" role="status">
        Loading Clinic Desk…
      </div>
    );
  }
  const value: Session = { me: data.me, clinic: data.clinic, isAdmin: data.me.roles.includes('ADMIN'), auth };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
