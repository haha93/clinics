# Clinic Appointment Management System: Requirements and Decisions

Source: Senior Full Stack / Solution Architect challenge.
Status: business rules agreed on 19 Dec 2026. Architecture and tooling choices are still open (see the end of this document).

## 1. Goal

Build a simplified clinic appointment system as a working vertical slice, and document its architecture and trade-offs. A smaller working slice with clear reasoning beats a larger incomplete one. Expected effort is 6 to 8 hours, and the submission is due within 5 calendar days in a Bitbucket repository.

Out of scope: medical records, diagnoses, prescriptions, histories, insurance and payments. Only fictional data is used.

## 2. Users and roles

| Role | Can do |
|---|---|
| RECEPTIONIST | Register, list and search patients; view doctors and free slots; book, reschedule, cancel and list appointments |
| ADMIN | Everything a receptionist can, plus edit doctor weekly schedules, mark doctor unavailability, view notifications, and manage staff |
| DOCTOR (future) | Not in this build. The data model supports it through `doctors.authUserId` |

The backend enforces every permission. Hiding UI controls is only a convenience.

## 3. Functional requirements

### FR-01 Patient registration
- Fields: Patient ID (system-generated), first name, last name, date of birth, email and mobile. All five input fields are mandatory.
- Validation runs in the form and on the server; the server has the final say. Errors are returned per field.
  - First and last name: 1 to 50 characters, trimmed; letters, spaces, hyphens and apostrophes only.
  - Date of birth: a real calendar date, not in the future, and no more than 120 years ago. Stored as `YYYY-MM-DD`.
  - Email: a valid format, at most 254 characters, stored lowercased.
  - Mobile: the default country is India, so a 10-digit number starting with 6 to 9 is accepted, as is a `+` country-code number. It is stored in E.164 form, for example `+919876543210`.
- **Uniqueness:** an email or a mobile number that is already registered cannot create a new patient. Each is checked independently, for example "This mobile number is already registered".
- A success message is shown after registration, including the new patient code.

### FR-02 Patient list
- Columns: patient code, name, date of birth, email and mobile.
- Case-insensitive search on first or last name, with page-based pagination.

### FR-03 Doctors
- Doctor code, name and specialization. Doctors are seeded; there is no doctor create/edit UI.
- Each doctor has a **weekly schedule** of bookable hours per weekday, for example Mon 09:00 to 13:00 and 14:00 to 17:00. Only ADMIN can edit it.
  - Block boundaries fall on :00 or :30, blocks on the same day cannot overlap, and a day may have several blocks.
  - Editing the schedule does not affect appointments that are already booked. Only new bookings and reschedules are checked against the new schedule.
- **Doctor unavailability:** an ADMIN can mark a doctor unavailable for a whole date or part of one, with a reason.
  - No slots are offered in that range, and new bookings there are rejected.
  - BOOKED appointments already in that range are **automatically cancelled** with the reason "Doctor unavailable". Each one publishes `AppointmentCancelled`, which creates a notification record.

### FR-04 Appointment booking
- The receptionist selects a patient, a doctor and an available slot, then confirms.
- Slots are 30 minutes long and start on :00 or :30. Free slots are the doctor's weekly schedule for the date, minus unavailability, minus BOOKED appointments, minus past times.
- Rules:
  - Only future slots can be booked, up to **15 days ahead**.
  - The slot must fall inside the doctor's schedule and must not be covered by unavailability.
  - **A doctor cannot be double-booked.** This is guaranteed under concurrency by a unique index.
  - **A patient may hold at most one upcoming (future, BOOKED) appointment per doctor.** Appointments with other doctors are allowed.
- The system generates a UUID and a readable appointment code, sets the status to BOOKED, and stores the appointment in MongoDB.
- A clinic time zone is set by `CLINIC_TIMEZONE`, which defaults to `Asia/Kolkata`. Times are stored in UTC and shown in clinic time.

### FR-04b Rescheduling (added)
- Rescheduling changes an existing upcoming BOOKED appointment in place. It keeps the same ID and code and stays BOOKED.
- The doctor stays the same; changing doctor means cancelling and booking again.
- The new slot must pass the same rules as a booking. The old slot is freed in the same step.
- The previous times are kept in `rescheduleHistory`.
- Rescheduling publishes `AppointmentRescheduled`, which creates a notification record.

### FR-05 Appointment list
- Columns: appointment code, patient name, doctor name, date and time (clinic time zone), and status.
- It can be filtered by date, doctor and status.

### FR-06 Cancellation
- Only upcoming BOOKED appointments can be cancelled, with an optional reason. The status becomes CANCELLED.
- A cancelled appointment no longer blocks the slot.
- Cancellation publishes `AppointmentCancelled`, which creates a notification record.

### FR-07 Notifications
- Booking, rescheduling and cancellation each publish an event: `AppointmentBooked`, `AppointmentRescheduled` or `AppointmentCancelled`.
- The Notification module consumes the event and records a notification, for example "Appointment booked successfully for Patient P000101 with Doctor D201." No real email or SMS is sent.
- Reliability:
  - A **transactional outbox** saves the event in the same transaction as the appointment change, so no event is lost.
  - Retries use backoff, and failed messages go to a dead-letter queue.
  - The consumer is **idempotent**: a unique `eventId` on notifications means a duplicate event is ignored.

### FR-08 Authentication and authorization
- **Keycloak** holds the credentials and roles, and is the only source of truth for roles.
- The API validates the JWT signature against Keycloak's published keys (JWKS), and checks the issuer, audience and expiry.
- Role guards run on every GraphQL resolver.
- Staff profile and HR data (name, contact, designation, department, date of joining, experience) lives in a Mongo `staff` collection, linked by `authUserId`, which is the Keycloak `sub`. Staff records store no role.
- Staff and demo users are seeded. A `me` query returns the logged-in person's profile and roles.
- Admins manage staff in the app: list, add, change role, deactivate and reactivate. The API does this through the Keycloak Admin API, with its own confidential client that may only manage users in the `clinic` realm.
  - A new person gets a temporary password, shown once to the admin, and must change it at first sign-in.
  - Deactivating blocks the person on their next request. A role change reaches a signed-in person when their token is refreshed, within 5 minutes.
  - Admins cannot change their own role or deactivate themselves.

## 4. Deliverables (from the brief)

- **Code:** React patient registration, the patient list and appointment booking; GraphQL queries and mutations; MongoDB persistence; double-booking prevention; publishing and consuming events. It must include validation, error handling and automated tests.
- **Docs:**
  - architecture diagram (synchronous and asynchronous calls marked)
  - database design (including concurrency)
  - event design (sample event, versioning, retries, duplicates, recovery)
  - security design
  - Google Cloud and Kubernetes deployment design
  - at least 3 ADRs in the form Context, Decision, Alternatives, Trade-offs
- **README:** how to run the app, how to run the tests, what is implemented, what is incomplete, assumptions, limitations, improvements, and disclosure of AI assistance.
- **Interview:** walk through and defend the design, then make a live change.

## 5. Future improvements already identified
- A DOCTOR role and doctor login, using `doctors.authUserId`.
- Editing staff profiles and resetting a password from the app.
- Recurring time off and holiday calendars.
- Real email and SMS delivery.

## 6. Still to decide (architecture and tooling)
- Modular monolith versus microservices. Proposed: a monolith API plus a separate notification worker.
- Event tool. Proposed: Google Cloud Pub/Sub, using the emulator locally.
- Frontend: React + TypeScript with **shadcn/ui** components (chosen 19 Dec, replaces the earlier MUI proposal). Still open: test stack, deployment details, and repo hosting (GitHub mirrored to Bitbucket, or Bitbucket directly).
