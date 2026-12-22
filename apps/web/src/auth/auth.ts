import type { Role } from '@clinic/contracts';
import Keycloak from 'keycloak-js';
import type { Root } from 'react-dom/client';
import { config } from '@/lib/config';

/** What the app needs from sign-in, whichever way it happens. */
export interface AuthSession {
  /** A fresh access token, or undefined in mock mode. */
  getToken(): Promise<string | undefined>;
  logout(): void;
  /** Present only in mock mode, so the role can be switched without Keycloak. */
  mock?: { role: Role; setRole(role: Role): void };
}

const MOCK_ROLE_KEY = 'clinic.mockRole';

export function mockRole(): Role {
  return localStorage.getItem(MOCK_ROLE_KEY) === 'ADMIN' ? 'ADMIN' : 'RECEPTIONIST';
}

function mockSession(): AuthSession {
  return {
    getToken: async () => undefined,
    logout: () => {
      localStorage.removeItem(MOCK_ROLE_KEY);
      window.location.assign('/');
    },
    mock: {
      role: mockRole(),
      setRole(role) {
        localStorage.setItem(MOCK_ROLE_KEY, role);
        window.location.reload();
      },
    },
  };
}

/**
 * Signs in with Keycloak (Authorization Code + PKCE). Staff who are not signed in are sent
 * to the Keycloak login page, so the app itself never sees a password.
 */
async function keycloakSession(): Promise<AuthSession> {
  const keycloak = new Keycloak({
    url: config.keycloakUrl,
    realm: config.keycloakRealm,
    clientId: config.keycloakClientId,
  });
  await keycloak.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false });
  return {
    async getToken() {
      try {
        await keycloak.updateToken(30);
      } catch {
        await keycloak.login();
      }
      return keycloak.token;
    },
    logout: () => void keycloak.logout({ redirectUri: window.location.origin }),
  };
}

export async function initAuth(root: Root): Promise<AuthSession> {
  if (config.useMocks) return mockSession();
  // Local only: a start page with demo sign-in buttons. Builds drop this branch and its file.
  if (import.meta.env.DEV) return (await import('./demo')).localSignIn(root, keycloakSession);
  return keycloakSession();
}
