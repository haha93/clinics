import { ErrorCode } from '@clinic/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import type { DoctorDoc } from '../src/database/documents.js';
import { at, Harness, MONDAY, NOW } from './harness.js';

const TUESDAY = '2026-12-22';
const h = new Harness();
let doctor: DoctorDoc;
let patient: { id: string; patientCode: string };

beforeAll(() => h.start());
afterAll(() => h.stop());
beforeEach(async () => {
  h.clock.current = NOW;
  doctor = await h.doctor();
  patient = await h.patient();
});

const bookMonday = async (time = '10:00') => {
  const { data, error } = await h.book(patient.id, doctor._id, at(MONDAY, time));
  if (error) throw new Error(error.message);
  return data.bookAppointment;
};

describe('booking', () => {
  it('saves the appointment and its event together', async () => {
    const appointment = await bookMonday();
    expect(appointment).toMatchObject({
      appointmentCode: expect.stringMatching(/^A\d{6}$/),
      patientName: 'Ananya Rao',
      doctorName: 'Dr. Meera Iyer',
      startTime: at(MONDAY, '10:00'),
      endTime: at(MONDAY, '10:30'),
      status: 'BOOKED',
      rescheduleHistory: [],
    });
    expect(await h.eventsFor(appointment.id)).toMatchObject([
      { eventType: 'AppointmentBooked', status: 'PENDING', payload: { patientCode: patient.patientCode } },
    ]);
  });

  it.each([
    ['in the past', '2026-12-18', '10:00'],
    ['off the half hour', MONDAY, '10:15'],
    ['in the lunch break', MONDAY, '13:00'],
    ['on a day off', '2026-12-20', '10:00'],
    ['after the booking window', '2027-01-04', '10:00'],
  ])('refuses a time %s', async (_, date, time) => {
    const { error } = await h.book(patient.id, doctor._id, at(date, time));
    expect(error?.code).toBe(ErrorCode.SLOT_NOT_AVAILABLE);
  });

  it('refuses a time inside time off', async () => {
    await h.markUnavailable(doctor._id, { startTime: '10:00', endTime: '11:00' });
    expect((await h.book(patient.id, doctor._id, at(MONDAY, '10:30'))).error?.code).toBe(ErrorCode.SLOT_NOT_AVAILABLE);
    expect((await h.book(patient.id, doctor._id, at(MONDAY, '11:00'))).error).toBeUndefined();
  });

  it('refuses a slot that is taken', async () => {
    await bookMonday();
    const other = await h.patient();
    expect((await h.book(other.id, doctor._id, at(MONDAY, '10:00'))).error?.code).toBe(ErrorCode.SLOT_ALREADY_BOOKED);
  });

  it('allows one upcoming appointment per doctor, and others with other doctors', async () => {
    const existing = await bookMonday();
    const { error } = await h.book(patient.id, doctor._id, at(TUESDAY, '10:00'));
    expect(error).toMatchObject({
      code: ErrorCode.PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT,
      existingAppointment: { id: existing.id, appointmentCode: existing.appointmentCode },
    });
    const otherDoctor = await h.doctor();
    expect((await h.book(patient.id, otherDoctor._id, at(MONDAY, '10:00'))).error).toBeUndefined();
  });

  it('allows a new appointment once the last one has passed', async () => {
    await bookMonday();
    h.clock.current = new Date(at(MONDAY, '10:00'));
    expect((await h.book(patient.id, doctor._id, at(TUESDAY, '10:00'))).error).toBeUndefined();
  });

  it('reports an unknown patient and an inactive doctor', async () => {
    const inactive = await h.doctor({ active: false });
    const slot = at(MONDAY, '10:00');
    expect((await h.book('nobody', doctor._id, slot)).error?.code).toBe(ErrorCode.PATIENT_NOT_FOUND);
    expect((await h.book(patient.id, inactive._id, slot)).error?.code).toBe(ErrorCode.DOCTOR_NOT_FOUND);
  });
});

describe('rescheduling', () => {
  it('moves the appointment, frees the old slot and keeps the history', async () => {
    const appointment = await bookMonday();
    const { data } = await h.reschedule(appointment.id, at(TUESDAY, '15:00'));
    expect(data.rescheduleAppointment).toMatchObject({
      id: appointment.id,
      appointmentCode: appointment.appointmentCode,
      status: 'BOOKED',
      startTime: at(TUESDAY, '15:00'),
      endTime: at(TUESDAY, '15:30'),
      rescheduleHistory: [
        { fromStart: at(MONDAY, '10:00'), toStart: at(TUESDAY, '15:00'), by: { name: 'Priya Nair' } },
      ],
    });
    const events = await h.eventsFor(appointment.id);
    expect(events.find((e) => e.eventType === 'AppointmentRescheduled')?.payload).toMatchObject({
      previousStartTime: at(MONDAY, '10:00'),
      startTime: at(TUESDAY, '15:00'),
    });
    const other = await h.patient();
    expect((await h.book(other.id, doctor._id, at(MONDAY, '10:00'))).error).toBeUndefined();
  });

  it('refuses a taken slot and leaves the appointment where it was', async () => {
    const appointment = await bookMonday();
    const other = await h.patient();
    await h.book(other.id, doctor._id, at(MONDAY, '11:00'));
    const { error } = await h.reschedule(appointment.id, at(MONDAY, '11:00'));
    expect(error?.code).toBe(ErrorCode.SLOT_ALREADY_BOOKED);
    const stored = await h.database.appointments.findOne({ _id: appointment.id });
    expect(stored).toMatchObject({ startTime: new Date(at(MONDAY, '10:00')), rescheduleHistory: [] });
    expect(await h.eventsFor(appointment.id)).toHaveLength(1);
  });

  it('refuses the same time', async () => {
    const appointment = await bookMonday();
    expect((await h.reschedule(appointment.id, at(MONDAY, '10:00'))).error?.code).toBe(ErrorCode.SLOT_NOT_AVAILABLE);
  });
});

describe('cancelling', () => {
  it('frees the slot and records the reason and event', async () => {
    const appointment = await bookMonday();
    const { data } = await h.cancel(appointment.id, ' Patient request ');
    expect(data.cancelAppointment).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Patient request' });
    const events = await h.eventsFor(appointment.id);
    expect(events.find((e) => e.eventType === 'AppointmentCancelled')?.payload).toMatchObject({
      cancellationReason: 'Patient request',
    });
    expect((await h.book(patient.id, doctor._id, at(MONDAY, '10:00'))).error).toBeUndefined();
  });

  it('refuses a cancelled, a past and an unknown appointment', async () => {
    const appointment = await bookMonday();
    h.clock.current = new Date(at(MONDAY, '10:00'));
    expect((await h.cancel(appointment.id)).error?.code).toBe(ErrorCode.APPOINTMENT_NOT_CHANGEABLE);
    h.clock.current = NOW;
    await h.cancel(appointment.id);
    expect((await h.cancel(appointment.id)).error?.code).toBe(ErrorCode.APPOINTMENT_NOT_CHANGEABLE);
    expect((await h.reschedule(appointment.id, at(TUESDAY, '10:00'))).error?.code).toBe(
      ErrorCode.APPOINTMENT_NOT_CHANGEABLE,
    );
    expect((await h.cancel('nothing')).error?.code).toBe(ErrorCode.APPOINTMENT_NOT_FOUND);
  });
});

describe('doctor time off', () => {
  const PREVIEW = `query ($input: MarkDoctorUnavailableInput!) {
    appointmentsAffectedByUnavailability(input: $input) { id }
  }`;

  it('cancels the appointments inside it, as previewed, and leaves the rest', async () => {
    const inside = await bookMonday('10:00');
    const other = await h.patient();
    const outside = (await h.book(other.id, doctor._id, at(MONDAY, '11:00'))).data.bookAppointment;
    const period = { startTime: '09:00', endTime: '11:00' };

    const preview = await h.as('ADMIN', PREVIEW, { input: { doctorId: doctor._id, date: MONDAY, reason: '', ...period } });
    expect(preview.data.appointmentsAffectedByUnavailability).toEqual([{ id: inside.id }]);

    const { data } = await h.markUnavailable(doctor._id, period);
    expect(data.markDoctorUnavailable.cancelledAppointments).toMatchObject([
      { id: inside.id, status: 'CANCELLED', cancellationReason: 'Doctor unavailable' },
    ]);
    expect((await h.eventsFor(inside.id)).map((e) => e.eventType).sort()).toEqual([
      'AppointmentBooked',
      'AppointmentCancelled',
    ]);
    expect((await h.database.appointments.findOne({ _id: outside.id }))?.status).toBe('BOOKED');
  });

  it('covers the whole day when no times are given, and can be removed', async () => {
    await bookMonday('16:30');
    const { data } = await h.markUnavailable(doctor._id);
    expect(data.markDoctorUnavailable.cancelledAppointments).toHaveLength(1);
    expect((await h.book(patient.id, doctor._id, at(MONDAY, '09:00'))).error?.code).toBe(ErrorCode.SLOT_NOT_AVAILABLE);

    const remove = 'mutation ($id: ID!) { removeDoctorUnavailability(id: $id) }';
    const { id } = data.markDoctorUnavailable.unavailability;
    expect((await h.as('ADMIN', remove, { id })).data.removeDoctorUnavailability).toBe(id);
    expect((await h.as('ADMIN', remove, { id })).error?.code).toBe(ErrorCode.UNAVAILABILITY_NOT_FOUND);
    expect((await h.book(patient.id, doctor._id, at(MONDAY, '09:00'))).error).toBeUndefined();
  });

  it.each([
    [{ date: '2026-12-18' }, 'date'],
    [{ startTime: '09:00' }, 'endTime'],
    [{ startTime: '09:10', endTime: '10:00' }, 'startTime'],
    [{ startTime: '11:00', endTime: '10:00' }, 'endTime'],
    [{ reason: '  ' }, 'reason'],
  ])('rejects %j', async (input, field) => {
    const { error } = await h.markUnavailable(doctor._id, input);
    expect(error?.fieldErrors?.map((e) => e.field)).toEqual([field]);
  });
});

describe('listing appointments', () => {
  const LIST = `query ($filter: AppointmentFilter, $sort: SortDirection) {
    appointments(filter: $filter, sort: $sort) { items { id } pageInfo { totalItems } }
  }`;
  const ids = async (filter: object, sort = 'ASC') =>
    (await h.as('RECEPTIONIST', LIST, { filter: { doctorId: doctor._id, ...filter }, sort })).data.appointments.items.map(
      (item: { id: string }) => item.id,
    );

  it('filters by date, status and search, in either order', async () => {
    const monday = await bookMonday('09:00');
    const zara = await h.patient({ firstName: 'Zara', lastName: 'Khan' });
    const tuesday = (await h.book(zara.id, doctor._id, at(TUESDAY, '16:30'))).data.bookAppointment;
    await h.cancel(monday.id);

    expect(await ids({})).toEqual([monday.id, tuesday.id]);
    expect(await ids({}, 'DESC')).toEqual([tuesday.id, monday.id]);
    expect(await ids({ dateFrom: TUESDAY })).toEqual([tuesday.id]);
    expect(await ids({ dateTo: MONDAY })).toEqual([monday.id]);
    expect(await ids({ statuses: ['CANCELLED'] })).toEqual([monday.id]);
    expect(await ids({ search: 'zara kh' })).toEqual([tuesday.id]);
    expect(await ids({ search: tuesday.appointmentCode.toLowerCase() })).toEqual([tuesday.id]);
    expect(await ids({ search: patient.patientCode })).toEqual([monday.id]);
  });
});
