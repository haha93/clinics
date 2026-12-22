# ADR 004: Transactional outbox and Google Cloud Pub/Sub

- Status: Accepted
- Date: 2026-12-19

## Context

When an appointment is booked, rescheduled or cancelled, an event must be published to an event streaming tool, and a consumer must create a notification record (FR-07). The brief leaves the tool to us and asks how we handle versioning, retries, duplicates and failure recovery.

Two requirements pull against each other. The event must reflect what was really committed: no event for a booking that rolled back, and no committed booking without its event. And booking must stay fast and available even if the event system is slow or down.

The target platform is Google Cloud.

## Decision

- **Pub/Sub** as the event stream: topic `appointment-events`, subscription `notification-worker`, and a dead-letter topic after 5 failed deliveries. Locally, the official Pub/Sub emulator in Docker Compose.
- **Transactional outbox.** The API writes the event to an `outbox` collection inside the same MongoDB transaction as the appointment. A relay inside the API polls the outbox, claims one event at a time with an atomic update, publishes it, and marks it `PUBLISHED`. Failed publishes retry with exponential backoff (1 s up to 5 min), and after 25 attempts the event is parked as `FAILED` for an operator.
- **At-least-once delivery with an idempotent consumer.** The event ID is fixed when the outbox record is written. The worker inserts the notification with that `eventId` under a unique index, so a duplicate is detected by the database and acknowledged without a second record.
- **Versioned envelope** (`eventId`, `eventType`, `eventVersion`, `aggregateId`, `occurredAt`, `payload`) with IDs and codes only, no personal data.

Full details: [event design](../event-design.md).

## Alternatives

1. **Publish directly from the request** after the transaction commits.
2. **Kafka** (Confluent Cloud or self-managed), or **RabbitMQ**.
3. **MongoDB change streams** on `appointments` as the event source, with no outbox.
4. **Pub/Sub exactly-once delivery** instead of an idempotent consumer.

## Trade-offs

Why the outbox rather than publishing directly:

- Publishing after commit loses the event if the process dies between the two steps, or if Pub/Sub is down at that moment. Publishing before commit announces bookings that may roll back (for example, the loser of a slot race). The outbox makes the write and the event atomic, using the transaction we already need for booking.
- Bookings do not wait for Pub/Sub, and keep working through a Pub/Sub outage.
- Cost: an extra collection and a relay loop, and notifications arrive about a second after the booking (the poll interval).

Why Pub/Sub rather than Kafka or RabbitMQ:

- Fully managed on Google Cloud, with retry policies, dead-lettering and IAM per topic and subscription built in, and an emulator for local work. Nothing to size or patch.
- Kafka offers ordered partitions, long retention and replay, and a richer ecosystem; it would be the choice for event sourcing or high-volume streams, at much higher operating cost. RabbitMQ would mean running brokers ourselves.
- What we give up: Pub/Sub ordering needs ordering keys and is not on by default; replay is limited to the retention window (or snapshots); and the emulator does not enforce IAM or dead-lettering exactly like the real service.

Why not change streams alone:

- A change stream on `appointments` would give events without an outbox, but the event would be derived from document diffs rather than from the business action, so "rescheduled" versus "cancelled by doctor unavailability" would have to be reverse-engineered. Resuming after downtime also depends on the oplog window. Change streams remain a good **trigger** for the relay later, to remove polling latency.

Why idempotency rather than exactly-once:

- A unique index on `eventId` is simple, testable and also covers duplicates that exactly-once delivery would not: relay re-publishes and manual replays from the dead-letter topic.

## Consequences

- Operators need two alerts: any `FAILED` outbox event, and any message in the dead-letter subscription. Both can be replayed safely.
- Every new consumer must be idempotent by `eventId`.
- Breaking changes to an event require a new `eventVersion` and a consumer-first rollout.
- The relay runs in every API replica. That is safe because of atomic claiming; at large scale it could move to its own deployment.
