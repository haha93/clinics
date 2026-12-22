import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeUser {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  enabled: boolean;
  credentials?: { type: string; value: string; temporary: boolean }[];
  roles: string[];
  loggedOut: boolean;
}

const ROLES = ['RECEPTIONIST', 'ADMIN', 'offline_access'].map((name) => ({ id: `role-${name}`, name }));

/** The few Keycloak Admin API endpoints the app uses, kept in memory. */
export class FakeKeycloak {
  readonly users = new Map<string, FakeUser>();
  tokensIssued = 0;
  /** Answers 500 to matching requests, written as "METHOD /path-ending". */
  failOn: RegExp | null = null;
  url!: string;

  private readonly server = createServer(async (request, response) => {
    const { status, body, headers } = this.answer(request.method!, request.url!, request, await read(request));
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(body === undefined ? undefined : JSON.stringify(body));
  });

  async start() {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(resolve));
  }

  add(id: string, roles: string[]): FakeUser {
    const user = { id, username: id, email: `${id}@x.test`, firstName: 'A', lastName: 'B', enabled: true, roles, loggedOut: false };
    this.users.set(id, user);
    return user;
  }

  byEmail(email: string) {
    return [...this.users.values()].find((user) => user.email === email);
  }

  private answer(
    method: string,
    path: string,
    request: IncomingMessage,
    text: string,
  ): { status: number; body?: unknown; headers?: Record<string, string> } {
    if (path === '/realms/clinic/protocol/openid-connect/token') {
      const form = new URLSearchParams(text);
      if (form.get('client_id') !== 'staff-client' || form.get('client_secret') !== 'staff-secret') return { status: 401 };
      this.tokensIssued++;
      return { status: 200, body: { access_token: 'service-token', expires_in: 300 } };
    }
    if (request.headers.authorization !== 'Bearer service-token') return { status: 401 };
    if (this.failOn?.test(`${method} ${path}`)) return { status: 500 };

    const body = text ? JSON.parse(text) : undefined;
    if (method === 'POST' && path === '/admin/realms/clinic/users') {
      if (this.byEmail(body.email)) return { status: 409 };
      if (body.email.startsWith('refused')) return { status: 400, body: { field: 'email', errorMessage: 'error-invalid-email' } };
      const id = randomUUID();
      this.users.set(id, { ...body, id, roles: ['offline_access'], loggedOut: false });
      return { status: 201, headers: { location: `${this.url}${path}/${id}` } };
    }

    const [, id, rest] = /^\/admin\/realms\/clinic\/users\/([^/]+)(.*)$/.exec(path) ?? [];
    const user = this.users.get(id ?? '');
    if (!user) return { status: 404 };
    const names = () => (body as { name: string }[]).map(({ name }) => name);
    switch (`${method} ${rest}`) {
      case 'GET ': {
        const { roles, loggedOut, credentials, ...profile } = user;
        return { status: 200, body: profile };
      }
      case 'PUT ':
        Object.assign(user, body);
        return { status: 204 };
      case 'DELETE ':
        this.users.delete(user.id);
        return { status: 204 };
      case 'POST /logout':
        user.loggedOut = true;
        return { status: 204 };
      case 'GET /role-mappings/realm':
        return { status: 200, body: ROLES.filter(({ name }) => user.roles.includes(name)) };
      case 'GET /role-mappings/realm/available':
        return { status: 200, body: ROLES.filter(({ name }) => !user.roles.includes(name)) };
      case 'POST /role-mappings/realm':
        user.roles.push(...names());
        return { status: 204 };
      case 'DELETE /role-mappings/realm':
        user.roles = user.roles.filter((role) => !names().includes(role));
        return { status: 204 };
      default:
        return { status: 405 };
    }
  }
}

async function read(request: IncomingMessage): Promise<string> {
  let text = '';
  for await (const chunk of request) text += chunk;
  return text;
}
