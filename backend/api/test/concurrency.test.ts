import { ErrorCode } from '@clinic/contracts';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { duplicateKeyFields } from '../src/database/database.js';
import { at, Harness, MONDAY, type Result } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());

const codes = (results: Result[]) => results.map((result) => result.error?.code ?? 'OK');
const times = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];
const patients = (count: number) => Promise.all(Array.from({ length: count }, () => h.patient()));

describe('simultaneous requests', () => {
  it('books a slot once when 20 patients want it', async () => {
    const doctor = await h.doctor();
    const people = await patients(20);
    const results = await Promise.all(people.map((p) => h.book(p.id, doctor._id, at(MONDAY, '10:00'))));

    expect(codes(results).sort()).toEqual(['OK', ...Array(19).fill(ErrorCode.SLOT_ALREADY_BOOKED)]);
    expect(await h.database.appointments.countDocuments({ doctorId: doctor._id })).toBe(1);
    expect(await h.database.outbox.countDocuments({ 'payload.doctorId': doctor._id })).toBe(1);
  });

  it('books every slot when patients want different ones', async () => {
    const doctor = await h.doctor();
    const people = await patients(times.length);
    const results = await Promise.all(people.map((p, i) => h.book(p.id, doctor._id, at(MONDAY, times[i]!))));
    expect(codes(results)).toEqual(times.map(() => 'OK'));
  });

  it('gives a patient one appointment when they ask for several times with one doctor', async () => {
    const doctor = await h.doctor();
    const [patient] = await patients(1);
    // Different days, so only the patient-doctor lock can stop them.
    const days = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'];
    const results = await Promise.all(days.map((day) => h.book(patient!.id, doctor._id, at(day, '10:00'))));
    expect(codes(results).sort()).toEqual([
      'OK',
      ...Array(4).fill(ErrorCode.PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT),
    ]);
  });

  it('moves only one appointment into a slot', async () => {
    const doctor = await h.doctor();
    const people = await patients(6);
    const booked = await Promise.all(people.map((p, i) => h.book(p.id, doctor._id, at(MONDAY, times[i]!))));
    const target = at('2026-12-22', '10:00');
    const results = await Promise.all(booked.map((b) => h.reschedule(b.data.bookAppointment.id, target)));
    expect(codes(results).sort()).toEqual(['OK', ...Array(5).fill(ErrorCode.SLOT_ALREADY_BOOKED)]);
  });

  it('cancels an appointment once', async () => {
    const doctor = await h.doctor();
    const [patient] = await patients(1);
    const { id } = (await h.book(patient!.id, doctor._id, at(MONDAY, '10:00'))).data.bookAppointment;
    const results = await Promise.all(Array.from({ length: 5 }, () => h.cancel(id)));
    expect(codes(results).sort()).toEqual([...Array(4).fill(ErrorCode.APPOINTMENT_NOT_CHANGEABLE), 'OK']);
    expect(await h.eventsFor(id)).toHaveLength(2);
  });

  it('never leaves a booking inside time off that is marked at the same moment', async () => {
    const people = await patients(times.length);
    for (let round = 0; round < 5; round++) {
      const doctor = await h.doctor();
      const bookings = people.map((p, i) => h.book(p.id, doctor._id, at(MONDAY, times[i]!)));
      const [mark, ...results] = await Promise.all([h.markUnavailable(doctor._id), ...bookings]);
      expect(mark!.error).toBeUndefined();
      expect(codes(results).every((code) => code === 'OK' || code === ErrorCode.SLOT_NOT_AVAILABLE)).toBe(true);
      expect(await h.database.appointments.countDocuments({ doctorId: doctor._id, status: 'BOOKED' })).toBe(0);
    }
  });
});

it('has an index that refuses a second booking even without the locks', async () => {
  const doctor = await h.doctor();
  const [patient] = await patients(1);
  const { id } = (await h.book(patient!.id, doctor._id, at(MONDAY, '10:00'))).data.bookAppointment;
  const original = await h.database.appointments.findOne({ _id: id });
  const copy = { ...original!, _id: 'copy', appointmentCode: 'copy' };
  const error = await h.database.appointments.insertOne(copy).catch((e: unknown) => e);
  expect(duplicateKeyFields(error)).toEqual(['doctorId', 'startTime']);
  await expect(h.database.appointments.insertOne({ ...copy, status: 'CANCELLED' })).resolves.toBeDefined();
});
