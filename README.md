# Clinic Desk

Clinic appointment management system. The rules are in [docs/requirements.md](docs/requirements.md) and the data model is in [docs/database-design.md](docs/database-design.md).

**Status:** the web app, the API and the notification worker are complete and run together locally.

## Run it locally

You need Node 22.18 or later, pnpm 10 and Docker.

```bash
pnpm setup   # install, create .env, start Docker services, seed
pnpm dev     # web, API and worker with reload
```

| What | Where |
|---|---|
| Web app | http://localhost:5173 |
| GraphQL API | http://localhost:4000/graphql |
| Keycloak | http://localhost:8081 (realm `clinic`) |
| MongoDB | `localhost:27017`, replica set `rs0`, no login, this machine only |
| Pub/Sub emulator | `localhost:8085`, project `clinic-local` |

The web app opens with two one-click buttons: **Demo admin** (`neha.joshi`) and **Demo user** (`priya.nair`, a receptionist). The choice is kept per browser tab, so you can show both roles side by side. The buttons exist only under `pnpm dev`: the dev server (`apps/web/demo-login.ts`) signs the demo user in, and a production build contains none of it.

To use the normal Keycloak page instead, choose **Sign in with a username and password**. Demo users are `priya.nair` (RECEPTIONIST) and `neha.joshi` (ADMIN). `pnpm setup:env` generates their passwords into `.env`, which git ignores. Run it again after pulling changes: it adds new settings and keeps the ones you have.

Admins add people on the **Staff** page. The new person signs in with their email and the temporary password shown there, then chooses their own.

Other commands: `pnpm seed` adds missing seed data, `pnpm infra:down` stops the services, and `pnpm infra:reset` **deletes the local database and all logins** and starts again.

Keycloak reads the realm file and the passwords in `.env` only when its volume is new. After changing either, use `pnpm infra:reset`, or make the same change in the Keycloak console.

## Tests

```bash
pnpm test
```

The API and worker tests need the MongoDB container (`pnpm infra:up`). Each suite creates its own database and drops it afterwards, so your local data is not touched. They do not need Keycloak or Pub/Sub.

## If events stop arriving

The Pub/Sub emulator forgets its topics when it restarts. Run `pnpm seed` to create them again. Bookings made in the meantime are safe: their events wait in the `outbox` collection and are retried.

An event that still fails after 25 attempts is kept with status `FAILED`. To send it again, set its `status` to `PENDING`, `attempts` to 0 and `nextAttemptAt` to now. A message the worker cannot process goes to the dead-letter topic after 5 deliveries.

## Layout

| Path | Purpose |
|---|---|
| `packages/contracts` | `schema/schema.graphql` is the API contract. Also holds the generated types, error codes (`src/errors.ts`) and event types (`src/events.ts`) |
| `apps/api` | NestJS GraphQL API, and the seed script |
| `apps/worker` | Notification consumer, and the Pub/Sub topic setup |
| `apps/web` | React app (Vite) |
| `infra/keycloak` | Realm import: roles, clients, demo users |

After changing the schema, run `pnpm build:contracts` to regenerate the types.

For a token in scripts or tests, use the `clinic-local-cli` Keycloak client with the password grant. It exists for local use only.
