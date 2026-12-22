import { Role } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import { ClinicConfig } from '../config.js';

export interface NewLogin {
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  temporaryPassword: string;
}

export class EmailTakenError extends Error {}
export class EmailRefusedError extends Error {}
export class LoginNotFoundError extends Error {}

interface RoleRef {
  id: string;
  name: string;
}

const CLINIC_ROLES: string[] = Object.values(Role);
const TIMEOUT_MS = 10_000;

/**
 * Manages staff logins through the Keycloak Admin API. Keycloak is the only
 * place that stores passwords and roles. The API signs in as its own client,
 * which may manage users in this realm and nothing else.
 */
@Injectable()
export class StaffLogins {
  private token: { value: string; expiresAt: number } | null = null;

  constructor(private readonly config: ClinicConfig) {}

  /** Returns the new user's ID, which is the `sub` in their tokens. */
  async create({ firstName, lastName, email, role, temporaryPassword }: NewLogin): Promise<string> {
    const response = await this.call('POST', '/users', {
      username: email,
      email,
      firstName,
      lastName,
      enabled: true,
      credentials: [{ type: 'password', value: temporaryPassword, temporary: true }],
    });
    if (response.status === 409) throw new EmailTakenError();
    if (response.status === 400) {
      const problem = (await response.json().catch(() => null)) as { field?: string } | null;
      if (problem?.field === 'email' || problem?.field === 'username') throw new EmailRefusedError();
    }
    await this.check(response);

    const authUserId = response.headers.get('location')!.split('/').at(-1)!;
    try {
      await this.setRole(authUserId, role);
    } catch (error) {
      await this.remove(authUserId);
      throw error;
    }
    return authUserId;
  }

  async remove(authUserId: string): Promise<void> {
    await this.check(await this.call('DELETE', user(authUserId)));
  }

  /** Null when the login is gone or has no clinic role. */
  async roleOf(authUserId: string): Promise<Role | null> {
    const response = await this.call('GET', `${user(authUserId)}/role-mappings/realm`);
    if (response.status === 404) return null;
    const names = (await this.json<RoleRef[]>(response)).map(({ name }) => name);
    // Someone with both roles can do everything an admin can.
    return [Role.ADMIN, Role.RECEPTIONIST].find((role) => names.includes(role)) ?? null;
  }

  async setRole(authUserId: string, role: Role): Promise<void> {
    const path = `${user(authUserId)}/role-mappings/realm`;
    const granted = await this.json<RoleRef[]>(await this.call('GET', path));
    if (!granted.some(({ name }) => name === role)) {
      const available = await this.json<RoleRef[]>(await this.call('GET', `${path}/available`));
      const wanted = available.find(({ name }) => name === role);
      if (!wanted) throw new Error(`Keycloak has no realm role ${role}`);
      await this.check(await this.call('POST', path, [wanted]));
    }
    const others = granted.filter(({ name }) => name !== role && CLINIC_ROLES.includes(name));
    if (others.length > 0) await this.check(await this.call('DELETE', path, others));
  }

  /** Disabling also ends the person's sessions, so they cannot get a new token. */
  async setEnabled(authUserId: string, enabled: boolean): Promise<void> {
    // Keycloak's update replaces the profile, so send back everything it returned.
    const current = await this.json<object>(await this.call('GET', user(authUserId)));
    await this.check(await this.call('PUT', user(authUserId), { ...current, enabled }));
    if (!enabled) await this.check(await this.call('POST', `${user(authUserId)}/logout`));
  }

  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    const { keycloakUrl, keycloakRealm } = this.config;
    return fetch(`${keycloakUrl}/admin/realms/${keycloakRealm}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const { keycloakUrl, keycloakRealm, staffClientId, staffClientSecret } = this.config;
    const response = await fetch(`${keycloakUrl}/realms/${keycloakRealm}/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: staffClientId,
        client_secret: staffClientSecret,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const granted = await this.json<{ access_token: string; expires_in: number }>(response);
    // Renewed 30 seconds early, so it does not expire on the way.
    this.token = { value: granted.access_token, expiresAt: Date.now() + (granted.expires_in - 30) * 1000 };
    return this.token.value;
  }

  private async json<T>(response: Response): Promise<T> {
    await this.check(response);
    return (await response.json()) as T;
  }

  private async check(response: Response): Promise<void> {
    if (response.ok) return;
    if (response.status === 404) throw new LoginNotFoundError();
    throw new Error(`Keycloak answered ${response.status} for ${new URL(response.url).pathname}`);
  }
}

const user = (authUserId: string) => `/users/${encodeURIComponent(authUserId)}`;
