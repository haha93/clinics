# Clinic Desk

Clinic appointment management system. The rules are in [docs/requirements.md](docs/requirements.md) and the data model is in [docs/database-design.md](docs/database-design.md).

**Status:** foundation only. The GraphQL contract, local infrastructure and seed data are in place. The apps are skeletons with no features yet.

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

Demo users are `priya.nair` (RECEPTIONIST) and `neha.joshi` (ADMIN). `pnpm setup:env` generates their passwords into `.env`, which git ignores.

Other commands: `pnpm seed` adds missing seed data, `pnpm infra:down` stops the services, and `pnpm infra:reset` **deletes the local database** and starts again.

If you change the passwords in `.env` or edit the realm file, recreate Keycloak: `docker compose up -d --force-recreate --wait keycloak`.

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
