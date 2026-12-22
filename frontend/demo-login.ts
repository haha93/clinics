import { fileURLToPath, URL } from 'node:url';
import { loadEnv, type Plugin } from 'vite';

/** The demo logins imported from infrastructure/keycloak/clinic-realm.json. */
const DEMO_LOGINS = {
  ADMIN: { username: 'neha.joshi', passwordSetting: 'DEMO_ADMIN_PASSWORD' },
  RECEPTIONIST: { username: 'priya.nair', passwordSetting: 'DEMO_RECEPTIONIST_PASSWORD' },
};

/**
 * Local only: signs in a demo user for the one-click buttons.
 *
 * `POST /__demo-login/ADMIN` (or `RECEPTIONIST`) answers with Keycloak's token response. The
 * passwords stay in this dev server process and never reach the browser. `vite build` does not
 * include this, and the Keycloak client it uses must not exist outside local realms.
 */
export function demoLogin(): Plugin {
  return {
    name: 'clinic-demo-login',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, fileURLToPath(new URL('..', import.meta.url)), '');
      const tokenUrl = `${env.VITE_KEYCLOAK_URL ?? 'http://localhost:8081'}/realms/${env.VITE_KEYCLOAK_REALM ?? 'clinic'}/protocol/openid-connect/token`;

      server.middlewares.use('/__demo-login', async (req, res) => {
        const reply = (status: number, body: object) => {
          res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end(JSON.stringify(body));
        };

        // Only this app, in a browser on this machine, even if the server was started with --host.
        const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
        if (!local || req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}`) {
          return reply(403, { message: 'Demo sign-in works only from the local web app.' });
        }
        const role = req.url?.slice(1);
        if (role !== 'ADMIN' && role !== 'RECEPTIONIST') return reply(404, { message: 'No such demo user.' });

        const { username, passwordSetting } = DEMO_LOGINS[role];
        try {
          const answer = await fetch(tokenUrl, {
            method: 'POST',
            body: new URLSearchParams({
              grant_type: 'password',
              client_id: 'clinic-local-cli',
              username,
              password: env[passwordSetting] ?? '',
            }),
          });
          if (answer.ok) return reply(200, (await answer.json()) as object);
          reply(502, {
            message: `Keycloak refused ${username}. Check that the login is active and its password still matches ${passwordSetting} in .env.`,
          });
        } catch {
          reply(502, { message: 'Can’t reach Keycloak. Start it with "pnpm infra:up", then try again.' });
        }
      });
    },
  };
}
