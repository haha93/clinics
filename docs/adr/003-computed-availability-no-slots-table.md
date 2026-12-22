# ADR 003: MongoDB model with computed availability and no slots collection

- Status: Accepted
- Date: 2026-12-19

## Context

Appointments are 30-minute slots. An ADMIN defines each doctor's weekly working hours (for example Monday 09:00 to 13:00) and can mark a doctor unavailable for a day or part of a day, which cancels the bookings inside it. Receptionists book future slots up to 15 days ahead. The brief asks us to explain how two concurrent requests are prevented from booking the same doctor and time, and the API may run as several replicas.

Two more rules have no natural single-document form: a patient may have only one upcoming appointment per doctor, and a booking must not slip in while a doctor's time off is being applied.

## Decision

- **No `slots` collection.** Each doctor document embeds a small `weeklySchedule` array. Free slots for a day are **computed on read**: split the day's blocks into 30-minute slots, remove time off, remove slots with a BOOKED appointment, remove past slots and anything beyond the booking window.
- **The appointment is the reservation.** A **unique partial index** on `appointments {doctorId, startTime}` where `status = "BOOKED"` makes it impossible for two BOOKED appointments to hold the same doctor and start time. Of two concurrent inserts, exactly one succeeds; the other gets a duplicate-key error, which the API returns as `SLOT_ALREADY_BOOKED`. Cancelling sets the status to `CANCELLED`, which takes the appointment out of the index and frees the slot.
- **Lock documents for rules an index cannot express.** Booking and rescheduling run in a MongoDB transaction that first increments a `patient_doctor_locks` document and a `doctor_day_locks` document. Two transactions that touch the same lock conflict, and MongoDB re-runs the loser, which then sees the winner's appointment (or the new time off) and fails cleanly.
- **Denormalize for reads.** Appointments copy the patient and doctor codes and names at booking time, so the appointment list needs no joins.
- **UUID `_id` plus readable codes** (`P000101`, `D201`, `A000001`) from an atomic counter, each with a unique index.

Full details: [database design](../database-design.md).

## Alternatives

1. **Pre-generated slots collection**: one document per doctor per 30 minutes, booked by flipping `status` from FREE to BOOKED with a conditional update.
2. **Optimistic version check on the doctor document**: read the doctor's version, book, and update the version only if unchanged.
3. **Application-level locking** (Redis locks or an in-memory mutex).
4. **A relational database** with an exclusion constraint on time ranges.

## Trade-offs

Why not a slots collection:

- It is a **second source of truth**. Every schedule change, every new day and every time-off entry must create, delete or rewrite slot documents, and a job must keep generating slots ahead of the booking window. If that job fails or lags, slots silently disappear or linger.
- Changing a weekly schedule becomes a bulk rewrite with its own race against bookings.
- It stores mostly empty data: a doctor with 8 hours a day has 16 slot documents per day, almost all FREE.

What computed availability costs:

- Reading availability does more work: it reads the doctor, the time off and the BOOKED appointments for the range, then computes. All three reads use indexes and are bounded by the 15-day window, so this is cheap. If it ever became hot, a materialized slots view could be added **as a cache derived from the source of truth**, never as the thing that decides a booking.
- The rules are checked twice: once for display, and again inside the booking transaction. The index is the final guard either way.

Why the unique partial index rather than alternatives 2 and 3:

- It is enforced by the database itself, so it holds **across any number of API replicas** and survives bugs in application code.
- An optimistic version on the doctor document would make every booking for a doctor conflict with every other, even for different times.
- External locks add a moving part (Redis), can expire mid-operation, and still need the database to be the final check.

Why MongoDB rather than a relational database:

- The brief specifies MongoDB. Its replica-set transactions, unique partial indexes and collations cover what this domain needs. Postgres's exclusion constraints would allow variable-length appointments more naturally; that is noted as the main thing we give up should appointment lengths ever vary.

## Consequences

- MongoDB must run as a replica set, even locally (single node), because the design uses multi-document transactions.
- Fixed 30-minute slots starting on :00 or :30 are what make an equality index enough. Variable-length appointments would need overlap checks inside the doctor-day lock instead.
- Lock documents accumulate (one per patient-doctor pair and per doctor-day). They are tiny; a TTL on `touchedAt` can clean up old ones.
- `backend/api/test/concurrency.test.ts` covers the races: 20 patients asking for one slot (one wins), one patient asking for several times with one doctor (one wins), two reschedules into one slot, a double cancel, booking while time off is being marked, and the index refusing a second booking even with the locks bypassed.
