# Event Design

Appointment changes are published as events on Google Cloud Pub/Sub. Today there is one consumer, the notification worker, which records a notification per event. The contract lives in `backend/contracts/src/events.ts` and is shared by the publisher (the API's outbox relay) and the consumer (`backend/worker`), so both are type-checked against the same definition.

## Events

| Event | Raised when | Extra payload fields |
|---|---|---|
| `AppointmentBooked` | `bookAppointment` commits | |
| `AppointmentRescheduled` | `rescheduleAppointment` commits | `previousStartTime` |
| `AppointmentCancelled` | `cancelAppointment` commits, or `markDoctorUnavailable` cancels a booking (one event per cancelled appointment) | `cancellationReason` (null when none was given) |

## Example: AppointmentBooked

Message body (JSON):

```json
{
  "eventId": "0b8f4a52-6d1e-4c8f-9a3b-2f6e1d7c9a10",
  "eventType": "AppointmentBooked",
  "eventVersion": 1,
  "aggregateId": "7c2e9d14-3b5a-4f61-8e0d-91a4b6c3d2f8",
  "occurredAt": "2026-12-20T09:12:45.318Z",
  "payload": {
    "appointmentId": "7c2e9d14-3b5a-4f61-8e0d-91a4b6c3d2f8",
    "appointmentCode": "A000042",
    "patientId": "e41d0c7a-58b2-4a9e-b6f3-0d2c8a17e955",
    "patientCode": "P000101",
    "doctorId": "3f6a2b90-1c4d-4e7f-a8b5-6d9e0f1a2b3c",
    "doctorCode": "D201",
    "startTime": "2026-12-22T04:30:00.000Z",
    "endTime": "2026-12-22T05:00:00.000Z"
  }
}
```

Message attributes: `eventType=AppointmentBooked`, `eventVersion=1`. Attributes let a subscription filter by type without parsing the body.

The notification the worker records for it:

> Appointment booked successfully for Patient P000101 with Doctor D201.

### Envelope fields

| Field | Meaning |
|---|---|
| `eventId` | UUID. Equal to the outbox record's `_id`, so it is fixed before publishing and stays the same on every retry. Consumers use it to drop duplicates. |
| `eventType` | One of the three types above. |
| `eventVersion` | Integer version of this event type's schema. Raised only for breaking changes. |
| `aggregateId` | The appointment ID. Every event about one appointment carries the same value. |
| `occurredAt` | When the change was committed (ISO 8601, UTC). |
| `payload` | The facts about the appointment. Times are UTC instants; consumers convert to the clinic time zone for display. |

### What the payload leaves out

The payload carries IDs and readable codes only: no patient names, email addresses, phone numbers or dates of birth. Events are copied into Pub/Sub, logs and dead-letter queues, so keeping personal data out of them keeps it in one place, MongoDB. A consumer that needs contact details (a future email sender, for example) looks them up by `patientId`, which also means it sends to the current address rather than one frozen in an old event.

## How an event travels

```mermaid
sequenceDiagram
  participant S as AppointmentsService
  participant M as MongoDB
  participant R as Outbox relay (in every API replica)
  participant P as Pub/Sub
  participant W as Worker
  participant D as Dead-letter topic

  S->>M: transaction: write appointment + outbox {status: PENDING}
  loop every OUTBOX_POLL_MS (1 s)
    R->>M: findOneAndUpdate: claim one due PENDING event,<br/>attempts += 1, nextAttemptAt = now + 60 s
    R->>P: publish (waits for the server's ack, 10 s timeout)
    alt published
      R->>M: status = PUBLISHED, publishedAt = now
    else failed
      R->>M: nextAttemptAt = now + backoff, lastError (FAILED after 25 attempts)
    end
  end
  P->>W: deliver (ack deadline 30 s)
  alt handled or duplicate
    W->>M: insert notification (unique eventId)
    W->>P: ack
  else error
    W->>P: nack, so Pub/Sub redelivers with 5 s to 300 s backoff
    P->>D: after 5 delivery attempts
  end
```

## Transactional outbox

The API never publishes to Pub/Sub inside a request. Instead, `OutboxService.add` inserts the event into the `outbox` collection **in the same MongoDB transaction** as the appointment change. Either both are saved or neither is. This avoids the two classic failures of publishing directly:

- The booking commits but the publish fails or the process dies: the event would be lost and no notification would ever exist.
- The publish succeeds but the transaction then rolls back (for example, a lost race for the slot): consumers would hear about a booking that does not exist.

A booking also does not wait on Pub/Sub, so a Pub/Sub outage does not stop the clinic from booking.

The relay (`backend/api/src/outbox/outbox.relay.ts`) runs inside every API replica. To keep replicas from sending the same event at the same moment, it **claims** an event with one atomic `findOneAndUpdate` that pushes `nextAttemptAt` 60 seconds into the future. Other replicas skip it until then, which is longer than the 10-second publish timeout.

## Retries

There are two retry loops, one on each side of Pub/Sub.

**Publishing (relay to Pub/Sub).** Exponential backoff per event: 1 s, 2 s, 4 s, and so on, capped at 5 minutes. After 25 attempts, about an hour and a half of trying, the event is set to `FAILED` with the last error message and an error is logged. Other events keep flowing; one stuck event does not block the rest.

**Consuming (Pub/Sub to worker).** The `notification-worker` subscription has a 30-second ack deadline and a retry policy of 5 s to 300 s backoff. If handling throws (MongoDB unreachable, a malformed message), the worker nacks and Pub/Sub redelivers later. If the worker crashes without acking, the ack deadline expires and Pub/Sub redelivers too.

## Duplicate handling

Delivery is **at least once**, end to end. Duplicates can come from:

- the relay publishing, then crashing before it marks the event `PUBLISHED`, so the event is published again after the claim expires;
- Pub/Sub redelivering a message whose ack was lost or late;
- an operator replaying events from the dead-letter topic or resetting `FAILED` events.

The worker is an **idempotent consumer**. `notifications` has a unique index on `eventId`, and the worker inserts with the event's own ID. A second copy hits the unique index (E11000), the worker treats that as "already done", acks the message and logs `Ignored duplicate`. Because the check is a database constraint, it holds even when two worker instances receive the same message at once.

Exactly-once delivery (Pub/Sub's exactly-once subscriptions or Kafka transactions) was not needed: an idempotent write is simpler and also covers replays.

## Ordering

The design does **not** rely on ordering. Each notification is an independent record of one event, so a cancellation that is recorded before its booking still produces the right two records.

A future consumer that keeps the current state of an appointment (a calendar sync, for example) would need order per appointment. The plan for that: publish with `orderingKey = aggregateId`, enable message ordering on its subscription, and have the consumer ignore any event older than the one it has already applied (compare `occurredAt`, or add a per-appointment sequence number to the payload).

## Versioning

- `eventVersion` is in both the body and the message attributes.
- **Additive changes keep the version.** A new optional field does not break consumers, which ignore fields they do not know.
- **Breaking changes raise the version**, for example renaming a field, changing a type or the meaning of a time. The rollout is:
  1. Release consumers that understand both v1 and v2.
  2. Switch the publisher to v2. Events already in the outbox keep their stored `eventVersion`, so the relay publishes them exactly as they were written.
  3. Once no v1 events remain in the outbox or the subscriptions (7 days is the outbox TTL and Pub/Sub's default retention), drop v1 support.
- If several consumers need v1 and v2 for a long time, publish v2 to a new topic (`appointment-events-v2`) instead, and run both side by side.
- The worker rejects versions and types it does not know (`parseEvent` throws). Such a message is nacked and, after 5 attempts, lands in the dead-letter topic rather than being half-processed. It can be replayed once a worker that understands it is deployed.

## Failure recovery

| Failure | What happens | Recovery |
|---|---|---|
| Pub/Sub unreachable, or the topic is missing (the emulator forgets topics on restart) | Bookings still succeed. Events wait in `outbox` as `PENDING` and are retried with backoff. | Automatic once Pub/Sub is back. Locally, `pnpm seed` recreates the topics. |
| Pub/Sub down for longer than ~1.5 hours | Events reach `FAILED` and stop retrying. An error is logged for each. | Alert on any `FAILED` outbox record. Replay: set `status: "PENDING"`, `attempts: 0`, `nextAttemptAt: now`. |
| API crashes after publishing, before marking `PUBLISHED` | The claim expires after 60 s and the event is published again. | Automatic; the worker drops the duplicate. |
| API crashes mid-transaction | The transaction aborts: no appointment and no event. | The user sees an error and tries again. |
| Worker down | Messages build up in the subscription (retained for 7 days by default). | Automatic when the worker starts again. Alert on the subscription's oldest unacked message age. |
| MongoDB unreachable from the worker | The insert fails, the worker nacks, Pub/Sub retries with backoff. | Automatic once MongoDB is back, unless 5 deliveries fail first, in which case see the next row. |
| Message fails 5 deliveries (bad data, unknown version, long outage) | Pub/Sub moves it to `appointment-events-dead-letter`. The `...-dead-letter-inspect` subscription keeps it. | Inspect, fix the cause, then republish it to `appointment-events`. Duplicates are safe. Alert on any message in the dead-letter subscription. |
| Subscription stream fails in the worker | The worker exits with an error. | The platform (Cloud Run or Kubernetes) restarts it. Unacked messages are redelivered. |

## Retention

- `outbox`: a TTL index removes `PUBLISHED` events 7 days after `publishedAt`. `PENDING` and `FAILED` events are kept until handled.
- Pub/Sub keeps unacknowledged messages for 7 days by default; the dead-letter inspection subscription should be set to the maximum (31 days) in production.
- `notifications`: kept. They are the clinic's record of what was announced.
