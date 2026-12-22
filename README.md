# Clinic Desk

Clinic appointment management system. The rules are in [docs/requirements.md](docs/requirements.md) and the data model is in [docs/database-design.md](docs/database-design.md).

**Status:** the web app, the API and the notification worker are complete and run together locally. See [what is implemented](#what-is-implemented) and [what is incomplete](#what-is-incomplete).

## Run it locally

You need Node 22.18 or later, pnpm 10 and Docker.

```bash
pnpm run setup   # install, create .env, start Docker services, seed
pnpm dev         # web, API and worker with reload
```

Type `run` in the first command. Plain `pnpm setup` is a command built into pnpm, and it does not install this project.

| What | Where |
|---|---|
| Web app | http://localhost:5173 |
| GraphQL API | http://localhost:4000/graphql |
| Keycloak | http://localhost:8081 (realm `clinic`) |
| MongoDB | `localhost:27017`, replica set `rs0`, no login, this machine only |
| Pub/Sub emulator | `localhost:8085`, project `clinic-local` |

The web app opens with two one-click buttons: **Demo admin** (`neha.joshi`) and **Demo user** (`priya.nair`, a receptionist). The choice is kept per browser tab, so you can show both roles side by side. The buttons exist only under `pnpm dev`: the dev server (`frontend/demo-login.ts`) signs the demo user in, and a production build contains none of it.

To use the normal Keycloak page instead, choose **Sign in with a username and password**. Demo users are `priya.nair` (RECEPTIONIST) and `neha.joshi` (ADMIN). `pnpm setup:env` generates their passwords into `.env`, which git ignores. Run it again after pulling changes: it adds new settings and keeps the ones you have.

Admins add people on the **Staff** page. The new person signs in with their email and the temporary password shown there, then chooses their own.

Other commands: `pnpm seed` adds missing seed data, `pnpm infra:down` stops the services, and `pnpm infra:reset` **deletes the local database and all logins** and starts again.

Keycloak reads the realm file and the passwords in `.env` only when its volume is new. After changing either, use `pnpm infra:reset`, or make the same change in the Keycloak console.

## Tests

```bash
pnpm test
```

The API and worker tests need the MongoDB container (`pnpm infra:up`). Each suite creates its own database and drops it afterwards, so your local data is not touched. They do not need Keycloak or Pub/Sub.

## Build the container images

The API and the worker each have a Dockerfile. Build both from the repository root:

```bash
docker build -f backend/api/Dockerfile -t clinic-api .
```

```bash
docker build -f backend/worker/Dockerfile -t clinic-worker .
```

Settings come from environment variables when a container starts, and none are built into the image. The web app has no image, because it is static files after `vite build`. Local development does not use these images. See [containerization](docs/deployment.md#containerization).

## If events stop arriving

The Pub/Sub emulator forgets its topics when it restarts. Run `pnpm seed` to create them again. Bookings made in the meantime are safe: their events wait in the `outbox` collection and are retried.

An event that still fails after 25 attempts is kept with status `FAILED`. To send it again, set its `status` to `PENDING`, `attempts` to 0 and `nextAttemptAt` to now. A message the worker cannot process goes to the dead-letter topic after 5 deliveries.

## Folder structure

```text
clinics/
├── frontend/                 React app (Vite)
│   ├── demo-login.ts         Local-only demo sign-in, part of the dev server
│   └── src/
│       ├── apollo/           GraphQL client
│       ├── auth/             Keycloak sign-in and the demo start page
│       ├── components/       Shared pieces, with basic controls in ui/
│       ├── graphql/          Every query and mutation
│       ├── lib/              Dates, validation and error helpers
│       ├── mocks/            In-browser API for mock mode and tests
│       ├── pages/            One file per screen
│       └── test/             Test setup
├── backend/
│   ├── api/                  NestJS GraphQL API, with its Dockerfile
│   │   ├── scripts/          Seed script for demo data
│   │   ├── src/
│   │   │   ├── appointments/ Book, reschedule, cancel, list, and doctor time off
│   │   │   ├── auth/         Token checks and role guard
│   │   │   ├── clinic/       Clinic settings query and /healthz
│   │   │   ├── common/       Clinic time, errors, paging and shared validation
│   │   │   ├── database/     MongoDB connection, indexes, transactions and locks
│   │   │   ├── doctors/      Doctor list, weekly schedules and free slots
│   │   │   ├── notifications/ Lists notifications (the worker writes them)
│   │   │   ├── outbox/       Saves events and publishes them to Pub/Sub
│   │   │   ├── patients/     Register, list and search
│   │   │   └── staff/        Staff profiles and their Keycloak logins
│   │   └── test/             API tests, run against MongoDB
│   ├── worker/               Notification consumer, with its Dockerfile
│   │   ├── src/              Event handling and Pub/Sub topic setup
│   │   └── test/
│   └── contracts/            Shared by the frontend, API and worker
│       ├── schema/           schema.graphql, the API contract
│       └── src/              Generated types, error codes and event types
├── infrastructure/
│   ├── keycloak/             Realm import: roles, clients and demo users
│   └── scripts/              create-env.mjs, which writes .env
├── docs/                     Architecture, database, event, security and deployment docs
│   └── adr/                  Decision records
├── .env.example              Every setting, with secrets left blank
├── docker-compose.yml        MongoDB, Keycloak and the Pub/Sub emulator
└── README.md
```

After changing the schema, run `pnpm build:contracts` to regenerate the types.

For a token in scripts or tests, use the `clinic-local-cli` Keycloak client with the password grant. It exists for local use only.

## What is implemented

Each feature works in the web app and is enforced by the API. The full rules are in [docs/requirements.md](docs/requirements.md).

| Feature | What works |
|---|---|
| FR-01 Patient registration | A form with checks on every field, repeated on the server. An email or mobile number can be registered only once. |
| FR-02 Patient list | Search by name or patient code, sorted and split into pages. |
| FR-03 Doctors | Four seeded doctors with a specialization and weekly working hours. Free 30-minute slots are worked out from those hours. |
| FR-04 Booking | Book a free slot up to 15 days ahead. A doctor cannot be double-booked, even by requests at the same moment, and a patient can have one upcoming appointment per doctor. |
| FR-05 Appointment list | Filter by date, doctor and status, or search by patient name, patient code or appointment code. |
| FR-06 Cancellation | Cancel an upcoming appointment, with an optional reason. The slot becomes free again. |
| FR-07 Notifications | Booking, rescheduling and cancelling each publish an event to Pub/Sub. The worker records one notification per event, with retries and a dead-letter topic for failures. |
| FR-08 Sign-in and roles | Keycloak sign-in with `RECEPTIONIST` and `ADMIN` roles. The API checks the token and role on every GraphQL operation. |

Added beyond the core features:

- **Rescheduling.** Move an upcoming appointment to another slot with the same doctor. The earlier times are kept.
- **Doctor schedules and time off.** Admins edit weekly hours and mark a doctor unavailable. They see which appointments will be cancelled before confirming.
- **Staff management.** Admins add staff, change roles, and deactivate or reactivate people.

## Architectural assumptions

- One clinic, one time zone (`CLINIC_TIMEZONE`, default `Asia/Kolkata`), and tens of staff rather than thousands.
- Every appointment lasts 30 minutes and starts on :00 or :30. The double-booking index relies on this.
- MongoDB runs as a replica set, because booking uses multi-document transactions.
- Only staff sign in. Patients have no login, and doctors are seeded rather than managed in the app.
- Events can be delivered more than once, so the worker ignores repeats.
- Notifications are records in the database. No email or SMS is sent.
- Only fictional data is used.

The reasons behind the main choices are in the [decision records](docs/adr/README.md).

## What is incomplete

- **Deployment.** The [Google Cloud and Kubernetes setup](docs/deployment.md) is a design. The API and worker have Dockerfiles, but nothing has been deployed, and there are no Kubernetes manifests or CI pipeline yet.
- **Health checks.** The API has `/healthz`, which also checks MongoDB. It has no separate liveness check, and the worker has no health endpoint.
- **Monitoring.** Logs are plain text. Structured logs, tracing, metrics and alerts are designed but not built.
- **Tests.** There are no automated browser tests against the running system, and no tests for expired or wrong-audience tokens.
- **Doctor login.** The data model allows for it, but there is no doctor role.

## Known limitations

- Searching patients by name matches any part of the name, so MongoDB checks every patient. This is fine for one clinic but would slow down with a very large patient list. Searching appointments by patient name has the same limit.
- Notifications appear about a second after a booking, because the API polls the outbox once a second.
- Events for one appointment can arrive out of order.
- An event that fails 25 times has to be [sent again by hand](#if-events-stop-arriving).
- Module boundaries in the API are a convention. Some modules read each other's collections directly (see [architecture](docs/architecture.md#api-modules)).
- The API has no rate limiting or query cost limit of its own.

## Improvements with more time

1. Add a CI pipeline and the missing health checks, then deploy to a staging environment.
2. Add browser tests for sign-in, booking, rescheduling and cancelling.
3. Add structured logs with a request ID that follows a booking through to its notification, and alerts for failed events.
4. Replace the name search with an indexed one, such as MongoDB Atlas Search.
5. Enforce module boundaries with a lint rule.
6. Limit request rate and query cost in the API.

## AI assistance

This project was built with AI assistance. Claude (Anthropic), used through Claude Code, helped write the code, tests and documentation. The commits it contributed to list it as a co-author.
