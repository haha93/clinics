# Architecture

Clinic Desk is a React web app, one NestJS GraphQL API split into business modules, and one notification worker. MongoDB holds the data, Google Cloud Pub/Sub carries appointment events, and Keycloak handles sign-in and roles.

Related documents: [database design](database-design.md), [event design](event-design.md), [security](security.md), [deployment](deployment.md), and the [decision records](adr/).

## System diagram

Solid arrows are **synchronous** calls: the caller waits for the answer. Dashed arrows are **asynchronous**: the caller hands off a message and carries on.

```mermaid
flowchart LR
  user(["Receptionist / Admin<br/>browser"])

  subgraph gcp["Google Cloud (proposed production setup)"]
    direction LR
    cdn["Cloud CDN + Cloud Storage<br/>React build (static files)"]
    lb["HTTPS Load Balancer<br/>+ Cloud Armor"]

    subgraph api["clinic-api: NestJS + Apollo GraphQL (Cloud Run or GKE)"]
      direction TB
      guard["Auth module<br/>AccessGuard + TokenVerifier"]
      patients["Patients module"]
      doctors["Doctors module<br/>schedules, free slots"]
      appts["Appointments module<br/>book, reschedule, cancel,<br/>doctor unavailability"]
      notifq["Notifications module<br/>(read only)"]
      staff["Staff module"]
      relay["Outbox relay<br/>(background loop)"]
    end

    worker["notification-worker<br/>Node.js (Cloud Run or GKE)"]
    topic[["Pub/Sub topic<br/>appointment-events"]]
    dlq[["Pub/Sub dead-letter topic"]]
    kc["Keycloak<br/>(Cloud Run or GKE)"]
    kcdb[("Cloud SQL Postgres<br/>Keycloak data")]
    sm["Secret Manager"]
    ops["Cloud Logging<br/>+ Monitoring"]
  end

  mongo[("MongoDB Atlas<br/>replica set on GCP,<br/>private endpoint")]

  user -- "HTTPS: load the app" --> cdn
  user -- "OIDC login: Authorization Code + PKCE" --> kc
  user -- "HTTPS GraphQL, Bearer access token" --> lb
  lb --> guard
  guard --> patients & doctors & appts & notifq & staff
  guard -- "JWKS keys (cached)" --> kc
  staff -- "Admin REST API, client credentials" --> kc
  patients & doctors & appts & notifq & staff -- "MongoDB driver,<br/>multi-document transactions" --> mongo
  appts -- "appointment + outbox event<br/>in one transaction" --> mongo
  relay -- "poll PENDING outbox" --> mongo
  relay -. "publish event (at least once)" .-> topic
  topic -. "streaming pull,<br/>retry with backoff" .-> worker
  topic -. "after 5 failed deliveries" .-> dlq
  worker -- "insert notification<br/>(unique eventId)" --> mongo
  kc --> kcdb
  sm -. "secrets injected at start" .-> api & worker & kc
  api & worker & kc -. "stdout logs, metrics" .-> ops
```

On a machine without Mermaid rendering, the same picture in words: the browser loads static files from the CDN, signs in with Keycloak, then calls the API with the access token. The API checks the token against Keycloak's keys, runs the business module, and reads and writes MongoDB. Booking, rescheduling and cancelling also write an event to the `outbox` collection in the same transaction. A background relay inside the API publishes those events to Pub/Sub, and the worker consumes them and writes `notifications`.

## Components

| Component | Code | Responsibility |
|---|---|---|
| Web app | `frontend` | React 19 + TypeScript (Vite), Apollo Client, shadcn/ui, keycloak-js. Screens for patients, booking, appointments, doctor schedules, notifications and staff. Has a mock mode that runs the GraphQL schema in the browser. |
| API contract | `backend/contracts` | `schema.graphql` is the single source of truth. Codegen produces TypeScript types for the API and the web app. Also holds error codes and the event types shared by the API and the worker. |
| GraphQL API | `backend/api` | NestJS 12 with Apollo. One deployable, split into modules (below). Stateless, so any number of replicas can run. |
| Notification worker | `backend/worker` | A small Node.js process. Pulls appointment events from Pub/Sub and records one notification per event. Creates the Pub/Sub topology on start. |
| MongoDB | | System of record. Runs as a replica set because booking relies on multi-document transactions. |
| Pub/Sub | | `appointment-events` topic, `notification-worker` subscription, dead-letter topic with an inspection subscription. Locally, the Pub/Sub emulator. |
| Keycloak | `infrastructure/keycloak` | Realm `clinic`: logins, passwords, the `RECEPTIONIST` and `ADMIN` roles, and three clients (`clinic-web`, `clinic-staff-admin`, and `clinic-local-cli` for local scripts only). |

### API modules

| Module | Owns | Roles |
|---|---|---|
| Core | Config, clock, clinic time zone, database connection and indexes | |
| Auth | Token check and role guard on every operation, `me` query | |
| Clinic | Settings query (time zone, booking window), `/healthz` | any staff |
| Patients | Register, list, search | RECEPTIONIST, ADMIN |
| Doctors | Doctor list, weekly schedules, free-slot calculation | read: both; edit schedule: ADMIN |
| Appointments | Book, reschedule, cancel, list; doctor unavailability (which cancels affected bookings) | both; unavailability: ADMIN |
| Outbox | Writes events inside the caller's transaction; the relay publishes them | |
| Notifications | Read side of the `notifications` collection | ADMIN |
| Staff | Staff list, add, change role, deactivate; talks to the Keycloak Admin API | ADMIN |

The modules share one database, and some read each other's collections directly. Appointments reads `patients` and `doctors` inside the booking transaction, so its checks and the new appointment succeed or fail together, and reads `staff` to show who made a change. Doctors reads `appointments` to work out free slots, and Auth reads `staff` on every request. These boundaries are a convention, not something the code enforces.

Notifications is the clearest boundary: the API only reads that collection and the worker is the only writer. That is the seam along which the system could later be split into services (see [ADR 001](adr/001-modular-monolith.md)).

## Synchronous and asynchronous communication

| From | To | Style | Protocol | Why |
|---|---|---|---|---|
| Browser | CDN | sync | HTTPS | Static files |
| Browser | Keycloak | sync | OIDC redirect, Authorization Code + PKCE | Sign-in, token refresh |
| Browser | API | sync | GraphQL over HTTPS, Bearer JWT | Receptionist needs an immediate answer: "booked" or "slot just taken" |
| API | Keycloak | sync | HTTPS: JWKS (cached), Admin REST API | Verify token signatures; manage staff logins |
| API | MongoDB | sync | MongoDB wire protocol, transactions | Read and write data; the unique index and transactions decide booking races |
| API (outbox relay) | Pub/Sub | **async** | gRPC publish | Hand off events after the booking has committed |
| Pub/Sub | Worker | **async** | Streaming pull, ack/nack | Notifications must not slow down or fail a booking |
| Worker | MongoDB | sync | MongoDB wire protocol | Insert the notification record |

The booking is synchronous because the user must know at once whether the slot is theirs. The notification is asynchronous because it is a side effect: if Pub/Sub or the worker is down, bookings keep working and notifications catch up later.

## Booking request, end to end

```mermaid
sequenceDiagram
  autonumber
  participant W as Web app
  participant A as API (Appointments)
  participant M as MongoDB
  participant R as Outbox relay
  participant P as Pub/Sub
  participant N as Worker

  W->>A: bookAppointment(patientId, doctorId, startTime) + Bearer token
  A->>A: verify token, check role, load active staff profile
  A->>M: start transaction
  A->>M: lock patient+doctor, lock doctor+day
  A->>M: check slot is in schedule, not blocked, in window, and patient has no upcoming booking with this doctor
  A->>M: insert appointment (unique index on doctorId+startTime where BOOKED)
  A->>M: insert outbox event AppointmentBooked (PENDING)
  A->>M: commit
  A-->>W: Appointment (or SLOT_ALREADY_BOOKED / PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT)
  Note over R,N: Asynchronous from here on
  R->>M: claim next due PENDING event
  R-)P: publish event
  R->>M: mark PUBLISHED
  P-)N: deliver message
  N->>M: insert notification (unique eventId)
  N-)P: ack
```

## Running locally versus in Google Cloud

| Part | Local (`docker-compose.yml`, `pnpm dev`) | Proposed on Google Cloud |
|---|---|---|
| Web | Vite dev server, port 5173 | Static build in Cloud Storage behind Cloud CDN |
| API | Node on the host, port 4000 | Cloud Run with always-on CPU (for the outbox relay), or a GKE Deployment |
| Worker | Node on the host | Cloud Run with an always-on instance, or a GKE Deployment |
| MongoDB | `mongo:8.0`, single-node replica set | MongoDB Atlas dedicated cluster (3 nodes) in the same region, private endpoint |
| Pub/Sub | Emulator | Pub/Sub |
| Keycloak | `start-dev`, H2 file in a Docker volume | Keycloak in production mode, backed by Cloud SQL for PostgreSQL |
| Secrets | `.env`, generated with random values, git-ignored | Secret Manager |

Details are in [deployment.md](deployment.md).

## Quality attributes

- **Correctness under concurrency.** Double-booking is prevented by a unique partial index, which holds across any number of API replicas. Per-patient and per-day lock documents serialize the rules that an index cannot express. See [database design](database-design.md#how-concurrent-requests-are-kept-safe).
- **Reliability.** The transactional outbox means an appointment is never saved without its event, or the event sent for a booking that rolled back. The worker is idempotent, so redelivery is harmless. See [event design](event-design.md).
- **Security.** Every GraphQL operation must declare its roles; one without a declaration is refused. Roles come only from the verified token. See [security](security.md).
- **Scalability.** The API and worker are stateless and scale out. Indexes cover the common lists and filters, but name search checks every record (see [database design](database-design.md#patients-patient-module)). The relay can run in every API replica because it claims events atomically.
- **Maintainability.** One typed contract (`schema.graphql`) shared by client and server, codegen for types, and module boundaries inside one repository.

## Known limits of this build

- Notifications are records in MongoDB only. No email or SMS is sent.
- The relay polls the outbox every second, so notifications arrive about a second after the booking. MongoDB change streams could replace polling.
- Patient name search matches anywhere in the name, so it checks every patient.
- The API and worker have Dockerfiles, but there are no Kubernetes manifests in the repository yet. The deployment is a design.
- Event ordering across one appointment is not guaranteed (see [event design](event-design.md#ordering)).
