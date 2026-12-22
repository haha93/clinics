# ADR 001: Modular monolith API plus a separate notification worker

- Status: Accepted
- Date: 2026-12-19

## Context

The brief names three business modules (Patient, Appointment, Notification) and says they may be "modules or services". The system serves front-desk staff at a clinic: tens of concurrent users, not thousands. It has to be built and explained in a few days by one developer, and it must be easy to run locally.

Booking is the one place where correctness really matters: no doctor may be double-booked, and a patient may hold only one upcoming appointment per doctor. Those rules touch patients, doctors, schedules, unavailability and appointments at once, and are enforced with MongoDB transactions.

Notification is different in nature. It reacts to appointment changes, must never slow down or fail a booking, and the brief explicitly asks for it to go through an event stream.

## Decision

- Build **one NestJS GraphQL API** (`backend/api`) split into modules: Auth, Clinic, Patients, Doctors, Appointments, Outbox, Notifications (read side) and Staff. They share one database and one deployable, and a module may read another module's collection when a rule or a view needs it.
- Build the **notification worker as a separate process** (`backend/worker`) that consumes appointment events from Pub/Sub and is the only writer of the `notifications` collection.
- Keep the shared contract (GraphQL schema, error codes, event types) in `backend/contracts`, in one pnpm monorepo.

## Alternatives

1. **Microservices: Patient, Appointment and Notification services**, each with its own database and API, joined by events or a GraphQL federation gateway.
2. **Everything in one process**, with the notification written by the API in the booking request or by an in-process event handler.
3. **Serverless functions** per operation (Cloud Functions).

## Trade-offs

What we gain:

- **Transactions instead of sagas.** Booking checks the patient, the doctor's schedule and unavailability and writes the appointment and its event in one MongoDB transaction. Split across services, the same rules would need distributed coordination (sagas, compensations, eventual consistency), which is harder to get right and to test.
- **Low operating cost.** Two Node containers instead of three or more services, a gateway and per-service databases. One build, one set of logs to follow.
- **Simple local setup and fast tests.** `pnpm dev` runs everything; API tests run against a real MongoDB without a network of services.
- **A real asynchronous boundary where it pays off.** The worker is separate, so a Pub/Sub or worker failure cannot affect booking, and it scales on its own. This also demonstrates the event-driven part of the brief honestly.

What we give up:

- The API modules scale together. If one module (say, availability queries) became hot, we would scale the whole API. At clinic scale this is cheap.
- Module boundaries are enforced by convention and code review, not by the network. Some modules already read each other's collections directly: Appointments reads patients, doctors and staff, and Doctors reads appointments.
- One deployable means one release train for all API modules.

## Consequences

- If the system grows (many clinics, separate teams), the seams are ready: Notifications is already a separate process and data owner, and Patients is the next candidate because it is referenced by ID and its data is copied into appointments at booking time. Extracting a module means giving it its own database and replacing direct reads of its collection with GraphQL calls or events.
- A lint rule (for example `eslint-plugin-boundaries`) could later make module boundaries a build failure instead of a convention.
