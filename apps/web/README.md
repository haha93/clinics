# @clinic/web

Clinic Desk front end: Vite, React 19, TypeScript, Tailwind v4 with shadcn/ui-style components (Radix), Apollo Client 4, react-hook-form + zod, keycloak-js.

| Command | What it does |
|---|---|
| `pnpm --filter @clinic/web dev` | App on http://localhost:5173 against the real API and Keycloak (settings from the root `.env`) |
| `pnpm --filter @clinic/web dev:mock` | Same app with no API or Keycloak: GraphQL runs in the browser against `packages/contracts/schema/schema.graphql`, with seeded demo data. Switch role in the sidebar |
| `pnpm --filter @clinic/web test` | Vitest + Testing Library, always against the mock |
| `pnpm --filter @clinic/web typecheck` | TypeScript |

Layout: `src/pages` (one file per screen), `src/components` (app pieces and `ui/` primitives), `src/graphql/operations.ts` (every query and mutation, typed from the contract), `src/lib` (dates in the clinic time zone, validation, error codes), `src/mocks` (in-memory API used by `dev:mock` and tests), `src/auth` (Keycloak sign-in and the session; `demo.tsx` is the local-only start page with demo buttons, served by `demo-login.ts`).

Notes
- All times are shown in the clinic time zone from the `clinic` query, whatever the browser's zone.
- The booking date strip renders whatever `doctorAvailability` returns; the window length is not hard-coded.
- Hiding admin screens is a convenience only. The API checks the role on every call.
- Expected API errors are handled by `extensions.code` (see `packages/contracts/src/errors.ts`), never by message text.
