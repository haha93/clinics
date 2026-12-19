import { afterAll, beforeAll, beforeEach, expect, it } from '@jest/globals';
import { backoffMs, MAX_ATTEMPTS, OutboxRelay } from '../src/outbox/outbox.relay.js';
import { at, Harness, MONDAY } from './harness.js';

const h = new Harness();
let relay: OutboxRelay;
beforeAll(async () => {
  await h.start();
  relay = h.app.get(OutboxRelay, { strict: false });
});
afterAll(() => h.stop());
beforeEach(async () => {
  await h.database.outbox.deleteMany({});
  h.publisher.published = [];
  h.publisher.failWith = null;
});

const book = async () => {
  const [doctor, patient] = [await h.doctor(), await h.patient()];
  return (await h.book(patient.id, doctor._id, at(MONDAY, '10:00'))).data.bookAppointment;
};

it('publishes a saved event in the contract format and marks it', async () => {
  const appointment = await book();
  await relay.drain();
  const [stored] = await h.eventsFor(appointment.id);
  expect(stored).toMatchObject({ status: 'PUBLISHED', attempts: 1, publishedAt: expect.any(Date) });
  expect(h.publisher.published).toEqual([
    {
      eventId: stored!._id,
      eventType: 'AppointmentBooked',
      eventVersion: 1,
      aggregateId: appointment.id,
      occurredAt: stored!.createdAt.toISOString(),
      payload: expect.objectContaining({ appointmentCode: appointment.appointmentCode }),
    },
  ]);
});

it('keeps the booking and retries later when Pub/Sub is down', async () => {
  h.publisher.failWith = new Error('Pub/Sub is down');
  const appointment = await book();
  await relay.drain();
  const [waiting] = await h.eventsFor(appointment.id);
  expect(waiting).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'Pub/Sub is down' });
  expect(waiting!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

  h.publisher.failWith = null;
  await h.database.outbox.updateOne({ _id: waiting!._id }, { $set: { nextAttemptAt: new Date() } });
  await relay.drain();
  expect(h.publisher.published).toHaveLength(1);
});

it('sets an event aside as FAILED after the last attempt', async () => {
  h.publisher.failWith = new Error('Rejected');
  const appointment = await book();
  await h.database.outbox.updateOne({ aggregateId: appointment.id }, { $set: { attempts: MAX_ATTEMPTS - 1 } });
  await relay.drain();
  expect((await h.eventsFor(appointment.id))[0]?.status).toBe('FAILED');
});

it('does not publish an event twice when two relays run', async () => {
  await Promise.all([book(), book(), book()]);
  await Promise.all([relay.drain(), relay.drain()]);
  expect(new Set(h.publisher.published.map((event) => event.eventId)).size).toBe(3);
  expect(h.publisher.published).toHaveLength(3);
});

it('doubles the wait up to five minutes', () => {
  expect([1, 2, 3, 20].map(backoffMs)).toEqual([1000, 2000, 4000, 300_000]);
});
