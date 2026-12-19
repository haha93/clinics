import { ErrorCode, FieldErrorCode } from '@clinic/contracts';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { at, AVAILABILITY, Harness, MONDAY } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());

const UPDATE = `mutation ($input: UpdateDoctorScheduleInput!) {
  updateDoctorSchedule(input: $input) { weeklySchedule { day start end } }
}`;
const updateSchedule = (doctorId: string, weeklySchedule: object[]) =>
  h.as('ADMIN', UPDATE, { input: { doctorId, weeklySchedule } });
const availability = async (doctorId: string, range: object = {}) =>
  (await h.as('RECEPTIONIST', AVAILABILITY, { doctorId, ...range })).data.doctorAvailability;

describe('weekly schedule', () => {
  it('replaces the schedule and returns it in order', async () => {
    const doctor = await h.doctor();
    const { data } = await updateSchedule(doctor._id, [
      { day: 'TUE', start: '09:00', end: '10:00' },
      { day: 'MON', start: '13:00', end: '14:30' },
      { day: 'MON', start: '09:00', end: '13:00' },
    ]);
    expect(data.updateDoctorSchedule.weeklySchedule.map((b: any) => `${b.day} ${b.start}`)).toEqual([
      'MON 09:00',
      'MON 13:00',
      'TUE 09:00',
    ]);
  });

  it('points at the block that overlaps', async () => {
    const doctor = await h.doctor();
    const { error } = await updateSchedule(doctor._id, [
      { day: 'WED', start: '12:30', end: '15:00' },
      { day: 'WED', start: '09:00', end: '13:00' },
    ]);
    expect(error?.fieldErrors).toMatchObject([{ field: 'weeklySchedule.0.start', code: FieldErrorCode.OVERLAP }]);
  });

  it.each([
    ['09:15', '10:00', 'weeklySchedule.0.start'],
    ['9:00', '10:00', 'weeklySchedule.0.start'],
    ['10:00', '10:00', 'weeklySchedule.0.end'],
  ])('rejects %s to %s', async (start, end, field) => {
    const doctor = await h.doctor();
    const { error } = await updateSchedule(doctor._id, [{ day: 'MON', start, end }]);
    expect(error?.fieldErrors?.[0]?.field).toBe(field);
  });

  it('reports an unknown doctor', async () => {
    expect((await updateSchedule('nobody', [])).error?.code).toBe(ErrorCode.DOCTOR_NOT_FOUND);
  });
});

describe('availability', () => {
  it('covers today to the last bookable date, with empty days included', async () => {
    const doctor = await h.doctor();
    const days = await availability(doctor._id);
    expect(days).toHaveLength(16);
    expect([days[0].date, days[15].date]).toEqual(['2026-12-19', '2027-01-03']);
    expect(days[0]).toMatchObject({ freeCount: 0, slots: [] });
    expect(days[2]).toMatchObject({ date: MONDAY, freeCount: 14 });
    expect(days[2].slots[0].startTime).toBe(at(MONDAY, '09:00'));
  });

  it('marks past, booked and unavailable slots', async () => {
    const doctor = await h.doctor({ weeklySchedule: [
      { day: 'SAT', start: '09:30', end: '11:00' },
      { day: 'MON', start: '09:00', end: '11:00' },
    ] });
    const patient = await h.patient();
    expect((await h.book(patient.id, doctor._id, at(MONDAY, '09:00'))).error).toBeUndefined();
    await h.markUnavailable(doctor._id, { startTime: '10:00', endTime: '10:30' });

    const [today] = await availability(doctor._id, { to: '2026-12-19' });
    expect(today.slots.map((s: any) => s.status)).toEqual(['PAST', 'PAST', 'FREE']);
    const [monday] = await availability(doctor._id, { from: MONDAY, to: MONDAY });
    expect(monday.slots.map((s: any) => s.status)).toEqual(['BOOKED', 'FREE', 'UNAVAILABLE', 'FREE']);
    expect(monday.freeCount).toBe(2);
  });

  it('leaves out dates outside the window', async () => {
    const doctor = await h.doctor();
    expect(await availability(doctor._id, { from: '2027-01-04', to: '2027-01-10' })).toEqual([]);
    expect(await availability(doctor._id, { from: '2026-12-01', to: '2026-12-19' })).toHaveLength(1);
  });
});
