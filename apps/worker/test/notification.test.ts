import { randomUUID } from 'node:crypto';
import type { AppointmentEvent } from '@clinic/contracts';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoClient, type Db } from 'mongodb';
import { NotificationConsumer } from '../src/consumer.js';
import { parseEvent, toNotification } from '../src/notification.js';

const payload = {
  appointmentId: randomUUID(),
  appointmentCode: 'A000041',
  patientId: randomUUID(),
  patientCode: 'P000102',
  doctorId: randomUUID(),
  doctorCode: 'D202',
  startTime: '2026-12-21T06:00:00.000Z',
  endTime: '2026-12-21T06:30:00.000Z',
};
const envelope = () => ({
  eventId: randomUUID(),
  eventVersion: 1 as const,
  aggregateId: payload.appointmentId,
  occurredAt: '2026-12-19T05:00:00.000Z',
});
const booked = (): AppointmentEvent => ({ ...envelope(), eventType: 'AppointmentBooked', payload });

describe('notification messages', () => {
  const message = (event: AppointmentEvent) => toNotification(event, 'Asia/Kolkata').message;

  it('describes a booking', () => {
    expect(message(booked())).toBe('Appointment booked successfully for Patient P000102 with Doctor D202.');
  });

  it('describes a reschedule in clinic time', () => {
    const event: AppointmentEvent = {
      ...envelope(),
      eventType: 'AppointmentRescheduled',
      payload: { ...payload, previousStartTime: '2026-12-20T06:00:00.000Z' },
    };
    expect(message(event)).toBe(
      'Appointment A000041 for Patient P000102 with Doctor D202 moved to Mon, 21 Dec 11:30 AM.',
    );
  });

  it.each([
    ['Doctor unavailable', 'cancelled: Doctor unavailable.'],
    [null, 'cancelled.'],
  ])('describes a cancellation with reason %s', (cancellationReason, ending) => {
    const event: AppointmentEvent = {
      ...envelope(),
      eventType: 'AppointmentCancelled',
      payload: { ...payload, cancellationReason },
    };
    expect(message(event)).toBe(`Appointment A000041 for Patient P000102 with Doctor D202 ${ending}`);
  });
});

describe('parseEvent', () => {
  it.each([
    ['text that is not JSON', 'hello'],
    ['null', 'null'],
    ['an unknown type', JSON.stringify({ ...booked(), eventType: 'Other' })],
    ['a newer version', JSON.stringify({ ...booked(), eventVersion: 2 })],
    ['an empty payload', JSON.stringify({ ...booked(), payload: {} })],
  ])('rejects %s', (_, data) => {
    expect(() => parseEvent(data)).toThrow();
  });
});

describe('NotificationConsumer', () => {
  const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0', { serverSelectionTimeoutMS: 5000 });
  let db: Db;
  let consumer: NotificationConsumer;

  beforeAll(async () => {
    db = client.db(`clinic_test_${randomUUID().slice(0, 8)}`);
    consumer = new NotificationConsumer(db, 'Asia/Kolkata');
    await consumer.ensureIndexes();
  });
  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('records an event once, even when copies arrive together', async () => {
    const event = booked();
    const results = await Promise.all(Array.from({ length: 10 }, () => consumer.handle(JSON.stringify(event))));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await db.collection('notifications').countDocuments({ eventId: event.eventId })).toBe(1);
  });
});
