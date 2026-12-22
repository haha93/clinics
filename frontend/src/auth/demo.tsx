import type { Role } from '@clinic/contracts';
import { Stethoscope } from 'lucide-react';
import { useState } from 'react';
import type { Root } from 'react-dom/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AuthSession } from './auth';

/*
 * Local only: the start page with one-click demo sign-in. auth.ts loads this file only under
 * `vite dev`, so a production build does not contain it. The dev server half is demo-login.ts.
 */

type Choice = Role | 'KEYCLOAK';

/** Kept per tab, so a demo admin and a demo user can be open side by side. */
const CHOICE_KEY = 'clinic.localSignIn';

const forget = () => sessionStorage.removeItem(CHOICE_KEY);

export function demoSession(role: Role): AuthSession {
  let token: { value: string; expiresAt: number } | undefined;
  let pending: Promise<string> | undefined;

  async function signIn() {
    const response = await fetch(`/__demo-login/${role}`, { method: 'POST' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message);
    token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return token.value;
  }

  return {
    async getToken() {
      // Same margin as the Keycloak session: renew in the last 30 seconds.
      if (token && token.expiresAt - Date.now() > 30_000) return token.value;
      pending ??= signIn().finally(() => (pending = undefined));
      return pending;
    },
    logout() {
      forget();
      window.location.assign('/');
    },
  };
}

const DEMO_USERS: { role: Role; label: string; detail: string }[] = [
  { role: 'ADMIN', label: 'Demo admin', detail: 'Neha Joshi, Admin' },
  { role: 'RECEPTIONIST', label: 'Demo user', detail: 'Priya Nair, Receptionist' },
];

export function LocalSignInPage({
  onSignedIn,
  onKeycloak,
}: {
  onSignedIn(role: Role, session: AuthSession): void;
  onKeycloak(): void;
}) {
  const [busy, setBusy] = useState<Role>();
  const [error, setError] = useState<string>();

  async function signIn(role: Role) {
    setBusy(role);
    setError(undefined);
    try {
      const session = demoSession(role);
      await session.getToken();
      onSignedIn(role, session);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo sign-in failed. Try again.');
      setBusy(undefined);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-sidebar p-6">
      <div className="grid w-full max-w-sm gap-6">
        <div className="flex items-center justify-center gap-2 text-lg font-semibold">
          <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
            <Stethoscope className="size-4" aria-hidden="true" />
          </span>
          Clinic Desk
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Choose a demo account</CardTitle>
            <CardDescription>One-click sign-in, available in local development only.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {DEMO_USERS.map(({ role, label, detail }) => (
              <Button
                key={role}
                variant={role === 'ADMIN' ? 'default' : 'outline'}
                className="h-auto flex-col gap-0.5 py-3"
                disabled={busy !== undefined}
                onClick={() => void signIn(role)}
              >
                <span>{busy === role ? 'Signing in…' : label}</span>
                <span className="text-xs font-normal opacity-80">{detail}</span>
              </Button>
            ))}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button variant="link" disabled={busy !== undefined} onClick={onKeycloak}>
              Sign in with a username and password
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

/** Resolves once someone is signed in: as a demo user, or through the normal Keycloak page. */
export async function localSignIn(root: Root, keycloakSession: () => Promise<AuthSession>): Promise<AuthSession> {
  async function throughKeycloak(): Promise<AuthSession> {
    const session = await keycloakSession();
    // Saved only after success, so going back from the Keycloak page shows the buttons again.
    sessionStorage.setItem(CHOICE_KEY, 'KEYCLOAK' satisfies Choice);
    return {
      ...session,
      logout() {
        forget();
        session.logout();
      },
    };
  }

  const choice = sessionStorage.getItem(CHOICE_KEY) as Choice | null;
  if (choice === 'ADMIN' || choice === 'RECEPTIONIST') return demoSession(choice);
  const backFromKeycloak = /[#&]state=/.test(window.location.hash);
  if (choice === 'KEYCLOAK' || backFromKeycloak) return throughKeycloak();

  return new Promise((resolve, reject) => {
    root.render(
      <LocalSignInPage
        onSignedIn={(role, session) => {
          sessionStorage.setItem(CHOICE_KEY, role);
          resolve(session);
        }}
        onKeycloak={() => throughKeycloak().then(resolve, reject)}
      />,
    );
  });
}
