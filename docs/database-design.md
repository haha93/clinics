# Database Design (MongoDB)

Status: settled on 19 Dec 2026. Updated 20 Dec 2026 for staff management (admins add, deactivate and change the role of staff in the app).

The API creates every index below when it starts (`backend/api/src/database/database.ts`), except the `notifications` indexes, which the worker creates because it owns that collection. `createIndexes` is idempotent, so every replica can run it.

## Conventions
- Every `_id` is a **UUID** (string, v4), and collections reference each other by these UUIDs.
- Every business entity also has a **readable code** for the UI and messages: `P000101`, `D201`, `A000001`, `S0001`. Codes come from an atomic counter and have a unique index.
- Instants (`startTime`, `createdAt`, and so on) are stored as UTC `Date` values. Calendar dates (`dateOfBirth`, unavailability `date`) are stored as `YYYY-MM-DD` strings so they cannot shift across time zones. Schedule times are `HH:mm` strings in the clinic time zone (`CLINIC_TIMEZONE`, default `Asia/Kolkata`).
- MongoDB runs as a replica set (a single node locally), because the design relies on multi-document transactions.

## Entity relationships

```
staff ──authUserId──> Keycloak user          doctors ──authUserId?──> Keycloak user (future)
patients 1 ───< appointments >─── 1 doctors
appointments 1 ───< notifications            doctors 1 ───< doctor_unavailability
appointments ──(same transaction)──> outbox ──publish──> Pub/Sub ──consume──> notifications
```

## Collections

### patients (Patient module)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | |
| `patientCode` | string | `P000101` |
| `firstName`, `lastName` | string | 1 to 50 characters |
| `dateOfBirth` | string | `YYYY-MM-DD` |
| `email` | string | lowercased |
| `phone` | string | E.164, for example `+919876543210` |
| `createdBy` | UUID | staff `_id` |
| `createdAt`, `updatedAt` | Date | |

Indexes:
- `{patientCode: 1}` unique
- `{email: 1}` unique
- `{phone: 1}` unique
- `{lastName: 1, firstName: 1}` with collation `{locale: "en", strength: 2}`, for case-insensitive sorting

Name search does not use an index to narrow the results. It matches text anywhere in the first or last name with a case-insensitive regular expression, so MongoDB checks every patient. That is acceptable for one clinic. At a larger scale, use Atlas Search or a prefix search on a normalized name field.

### doctors (Appointment module, seeded)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | |
| `doctorCode` | string | `D201` |
| `name`, `specialization` | string | |
| `active` | bool | |
| `authUserId` | string? | Keycloak `sub`, for a future DOCTOR login |
| `weeklySchedule` | array | `[{day: "MON", start: "09:00", end: "13:00"}, ...]` |
| `updatedBy`, `updatedAt` | | |

`weeklySchedule` is embedded because it is small and bounded, always read together with the doctor, and updated atomically. A pre-generated `slots` collection was rejected: it would create a second source of truth that must be regenerated on every schedule change. Block boundaries fall on :00 or :30, and blocks on the same day must not overlap.

Indexes:
- `{doctorCode: 1}` unique
- `{specialization: 1}`
- `{authUserId: 1}` unique, partial (only where it exists)

### doctor_unavailability (Appointment module)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | |
| `doctorId` | UUID | |
| `date` | string | `YYYY-MM-DD` |
| `startTime`, `endTime` | string? | `HH:mm`; leaving both out means the whole day |
| `reason` | string | |
| `createdBy`, `createdAt` | | |

Indexes:
- `{doctorId: 1, date: 1}`

### staff (identity profile)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | |
| `staffCode` | string | `S0001` |
| `authUserId` | string | Keycloak `sub` |
| `firstName`, `lastName`, `email`, `phone` | string | |
| `designation`, `department` | string | |
| `dateOfJoining` | string | `YYYY-MM-DD` |
| `experienceYears` | number | |
| `active` | bool | `false` blocks every API call, even with a valid token |
| `createdAt`, `updatedAt` | Date | |

There is no role field: roles live only in Keycloak and are read from the token. The Staff page shows each person's role by asking the Keycloak Admin API.

Who writes it:
- The seed script adds the demo staff.
- An ADMIN adds a person with `createStaff`. The API creates the Keycloak login first (with a temporary password and the chosen role), then inserts the profile with that login's `sub` as `authUserId`. If the insert fails, the API deletes the new login, so no login is left without a profile.
- `setStaffActive` keeps `active` and the Keycloak login's `enabled` flag in step. Deactivating writes the profile first, then disables the login and ends its sessions. Reactivating does the reverse. Either way, if the second step fails the person stays blocked, and repeating the action finishes it.

Indexes:
- `{staffCode: 1}` unique
- `{authUserId: 1}` unique
- `{email: 1}` unique. The API also checks Keycloak, which refuses a second login with the same email.

The staff list is sorted by last name and first name with a case-insensitive collation. No index backs that sort, because a clinic has tens of staff, not thousands. If that changes, add `{lastName: 1, firstName: 1}` with the same collation, as on `patients`.

### appointments (Appointment module)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | |
| `appointmentCode` | string | `A000001` |
| `patientId`, `doctorId` | UUID | |
| `patientCode`, `patientName`, `doctorCode`, `doctorName` | string | copies made at booking time, so the list needs no joins |
| `startTime`, `endTime` | Date (UTC) | 30 minutes; starts on :00 or :30 clinic time |
| `status` | enum | `BOOKED` or `CANCELLED` |
| `cancellationReason` | string? | |
| `rescheduleHistory` | array | `[{fromStart, toStart, at, by}]` |
| `createdBy`, `cancelledBy` | UUID | staff `_id` |
| `createdAt`, `updatedAt`, `cancelledAt` | Date | |

Indexes:
- `{doctorId: 1, startTime: 1}` **unique, partial `{status: "BOOKED"}`**. This prevents double-booking a doctor, and a cancelled appointment frees the slot automatically.
- `{appointmentCode: 1}` unique
- `{startTime: 1}` for the list and date filters
- `{patientId: 1, doctorId: 1, startTime: 1}` for the one-upcoming-per-doctor check
- `{status: 1, startTime: 1}` for status filters

Two appointment list filters have no index of their own. A doctor filter can use the unique index only when the status filter is `BOOKED`, because that index is partial. A patient name search matches anywhere in `patientName`, so it checks every appointment that the other filters leave.

### patient_doctor_locks and doctor_day_locks (concurrency helpers)
- `patient_doctor_locks`: `{_id: "<patientId>:<doctorId>", version, touchedAt}`
- `doctor_day_locks`: `{_id: "<doctorId>:<YYYY-MM-DD>", version, touchedAt}`

Each use increments `version`. Writing an unchanged `touchedAt` would be a no-op, and a no-op causes no write conflict.

### notifications (Notification module)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | |
| `eventId` | UUID | the event that created this record |
| `type` | enum | `APPOINTMENT_BOOKED`, `APPOINTMENT_RESCHEDULED` or `APPOINTMENT_CANCELLED` |
| `appointmentId` | UUID | |
| `appointmentCode`, `patientCode`, `doctorCode` | string | |
| `message` | string | "Appointment booked successfully for Patient P000101 with Doctor D201." |
| `createdAt` | Date | |

Indexes:
- `{eventId: 1}` **unique**, so duplicate deliveries are ignored (idempotent consumer)
- `{appointmentId: 1}`
- `{createdAt: -1}`

### outbox (Appointment module)
| Field | Type | Notes |
|---|---|---|
| `_id` | UUID | the event ID |
| `eventType`, `eventVersion` | string, int | |
| `aggregateId` | UUID | the appointment ID |
| `payload` | object | |
| `status` | enum | `PENDING`, `PUBLISHED` or `FAILED` |
| `attempts`, `nextAttemptAt`, `lastError` | | retries with backoff |
| `createdAt`, `publishedAt` | Date | |

Indexes:
- `{status: 1, nextAttemptAt: 1}`, used by the relay
- TTL on `publishedAt`, 7 days

### counters
- `{_id: "patient" | "doctor" | "appointment" | "staff", seq}`, incremented with `findOneAndUpdate($inc, upsert)`.
- The API hands out patient, appointment and staff codes. Doctors are seeded with fixed codes (`D201` to `D204`); the `doctor` counter is seeded so a future "add doctor" feature can continue from there.

## How concurrent requests are kept safe

**1. The same doctor and slot.** The unique partial index on `{doctorId, startTime}` for `BOOKED` appointments lets only one insert win. The loser gets a duplicate-key error (E11000), which the API maps to `SLOT_ALREADY_BOOKED`. This guarantee holds no matter how many API replicas are running.

**2. One upcoming appointment per patient per doctor.** This cannot be a plain index, because "upcoming" depends on the current time. Booking and rescheduling therefore run inside a transaction:
1. Upsert the `patient_doctor_locks` record for the patient and doctor. Two transactions writing the same record cause a write conflict, so they are serialized.
2. Check that the patient has no BOOKED appointment with this doctor where `startTime > now`. A reschedule excludes the appointment being moved.
3. Insert or update the appointment, and insert the outbox event.

The retry loop in `withTransaction` re-runs the losing transaction. On the re-run it sees the winner's appointment and fails with `PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT`.

**3. Booking versus marking unavailability.** Both operations also upsert `doctor_day_locks` for the affected doctor and date in their transactions. Without this, a booking could slip in after the unavailability transaction had already looked for appointments to cancel. With it, the two serialize: either the booking is cancelled by the unavailability, or the booking sees the unavailability and is rejected.

**4. Readable codes.** The atomic `$inc` on `counters` never hands out the same code twice. A failed transaction can leave a gap in the sequence, which is acceptable.

## Free-slot calculation (query, not storage)
Free slots for a doctor and date are calculated as:
1. Take the weekly-schedule blocks for that weekday and split them into 30-minute slots.
2. Remove slots covered by unavailability.
3. Remove slots that have a BOOKED appointment.
4. Remove past slots, and anything beyond the 15-day window.

The availability query is read-only. The booking transaction validates the same rules again, and the indexes are the final guarantee.
