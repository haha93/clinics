import { makeExecutableSchema } from '@graphql-tools/schema';
import typeDefs from '@clinic/contracts/schema.graphql?raw';
import type {
  Appointment,
  AppointmentFilter,
  CreateStaffInput,
  DayAvailability,
  Doctor,
  DoctorUnavailability,
  FieldError,
  MarkDoctorUnavailableInput,
  Notification,
  NotificationType,
  Patient,
  RegisterPatientInput,
  Role,
  ScheduleBlockInput,
  Slot,
  StaffMember,
} from '@clinic/contracts';
import { GraphQLError, GraphQLScalarType } from 'graphql';
import { addDays, localDateOf, minutesOf, timeFromMinutes, todayIn, weekdayOf, WEEKDAYS, zonedToUtc } from '@/lib/dates';
import { patientSchema, staffSchema } from '@/lib/validation';
import { seedDoctors, seedPatients, seedStaff } from './seed';

/**
 * An in-memory stand-in for backend/api, built on the real contract schema so every query
 * the app sends is validated against it. It follows the business rules in docs/requirements.md
 * closely enough for UI work and tests; it is not the source of truth for those rules.
 */

const TIME_ZONE = 'Asia/Kolkata';
const SLOT_MINUTES = 30;
const WINDOW_DAYS = 15;

export interface MockBackendOptions {
  now?: () => Date;
  role?: Role;
  /** Milliseconds to wait before each answer, so loading states show in the browser. */
  latencyMs?: number;
}

type StoredAppointment = Omit<Appointment, '__typename'>;

function fail(code: string, message: string, extra: Record<string, unknown> = {}): never {
  throw new GraphQLError(message, { extensions: { code, ...extra } });
}

function validationFailed(fieldErrors: FieldError[]): never {
  fail('VALIDATION_FAILED', 'Some fields are not valid.', { fieldErrors });
}

const uuid = () => crypto.randomUUID();
const pad = (n: number, width: number) => String(n).padStart(width, '0');

function paginate<T>(all: T[], page = 1, pageSize = 10) {
  const size = Math.min(Math.max(pageSize, 1), 100);
  const totalPages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.max(page, 1);
  return {
    items: all.slice((current - 1) * size, current * size),
    pageInfo: { page: current, pageSize: size, totalItems: all.length, totalPages },
  };
}

const passthrough = (name: string) =>
  new GraphQLScalarType({ name, serialize: (v) => v, parseValue: (v) => v, parseLiteral: (ast) => ('value' in ast ? ast.value : null) });

export function createMockBackend(options: MockBackendOptions = {}) {
  const now = options.now ?? (() => new Date());
  const state = {
    role: options.role ?? ('RECEPTIONIST' as Role),
    patients: [] as Patient[],
    doctors: seedDoctors.map((d) => ({ ...d, active: true, weeklySchedule: [...d.weeklySchedule] })) as Doctor[],
    appointments: [] as StoredAppointment[],
    unavailability: [] as DoctorUnavailability[],
    notifications: [] as Notification[],
    staff: (['RECEPTIONIST', 'ADMIN'] as const).map((role) => ({ ...seedStaff[role], active: true, role })) as StaffMember[],
    counters: { patient: 100, appointment: 0, staff: 2 },
  };

  const today = () => todayIn(TIME_ZONE, now());
  const lastBookable = () => addDays(today(), WINDOW_DAYS);
  const staff = () => seedStaff[state.role];
  const staffRef = () => ({ id: staff().id, name: `${staff().firstName} ${staff().lastName}` });

  const requireAdmin = () => {
    if (state.role !== 'ADMIN') fail('FORBIDDEN', 'Only an admin can do this.');
  };
  const findDoctor = (id: string) => state.doctors.find((d) => d.id === id) ?? fail('DOCTOR_NOT_FOUND', 'Doctor not found.');
  const findPatient = (id: string) => state.patients.find((p) => p.id === id) ?? fail('PATIENT_NOT_FOUND', 'Patient not found.');
  const findAppointment = (id: string) =>
    state.appointments.find((a) => a.id === id) ?? fail('APPOINTMENT_NOT_FOUND', 'Appointment not found.');

  const findOtherStaff = (id: string) => {
    if (id === staff().id) fail('CANNOT_CHANGE_OWN_ACCESS', 'You can’t change your own access. Ask another admin.');
    return state.staff.find((s) => s.id === id) ?? fail('STAFF_NOT_FOUND', 'This staff member does not exist.');
  };

  const isUpcomingBooked = (a: StoredAppointment) => a.status === 'BOOKED' && new Date(a.startTime) > now();

  const covers = (u: DoctorUnavailability, startIso: string) => {
    if (localDateOf(startIso, TIME_ZONE) !== u.date) return false;
    if (!u.startTime || !u.endTime) return true;
    const start = zonedToUtc(u.date, u.startTime, TIME_ZONE);
    const end = zonedToUtc(u.date, u.endTime, TIME_ZONE);
    return startIso >= start && startIso < end;
  };

  function slotsFor(doctor: Doctor, date: string): Slot[] {
    const day = weekdayOf(date);
    const blocks = doctor.weeklySchedule.filter((b) => b.day === day).sort((a, b) => a.start.localeCompare(b.start));
    const slots: Slot[] = [];
    for (const block of blocks) {
      for (let m = minutesOf(block.start); m + SLOT_MINUTES <= minutesOf(block.end); m += SLOT_MINUTES) {
        const startTime = zonedToUtc(date, timeFromMinutes(m), TIME_ZONE);
        const endTime = zonedToUtc(date, timeFromMinutes(m + SLOT_MINUTES), TIME_ZONE);
        let status: Slot['status'] = 'FREE';
        if (new Date(startTime) <= now()) status = 'PAST';
        else if (state.unavailability.some((u) => u.doctorId === doctor.id && covers(u, startTime))) status = 'UNAVAILABLE';
        else if (state.appointments.some((a) => a.doctorId === doctor.id && a.status === 'BOOKED' && a.startTime === startTime))
          status = 'BOOKED';
        slots.push({ startTime, endTime, status });
      }
    }
    return slots;
  }

  function checkSlot(doctor: Doctor, startTime: string, ignoreAppointmentId?: string) {
    const date = localDateOf(startTime, TIME_ZONE);
    if (date < today() || date > lastBookable()) fail('SLOT_NOT_AVAILABLE', 'That time is outside the booking window.');
    const slot = slotsFor(doctor, date).find((s) => s.startTime === new Date(startTime).toISOString());
    if (!slot) fail('SLOT_NOT_AVAILABLE', 'That time is not in the doctor’s hours.');
    if (slot.status === 'PAST' || slot.status === 'UNAVAILABLE') fail('SLOT_NOT_AVAILABLE', 'That time can’t be booked.');
    const holder = state.appointments.find(
      (a) => a.doctorId === doctor.id && a.status === 'BOOKED' && a.startTime === slot.startTime && a.id !== ignoreAppointmentId,
    );
    if (holder) fail('SLOT_ALREADY_BOOKED', 'That time was just taken.');
    return slot;
  }

  function notify(type: NotificationType, a: StoredAppointment, message: string) {
    state.notifications.unshift({
      id: uuid(),
      type,
      appointmentId: a.id,
      appointmentCode: a.appointmentCode,
      patientCode: a.patientCode,
      doctorCode: a.doctorCode,
      message,
      createdAt: now().toISOString(),
    });
  }

  function cancel(a: StoredAppointment, reason: string | null) {
    a.status = 'CANCELLED';
    a.cancellationReason = reason;
    a.cancelledAt = now().toISOString();
    notify(
      'APPOINTMENT_CANCELLED',
      a,
      `Appointment ${a.appointmentCode} for Patient ${a.patientCode} with Doctor ${a.doctorCode} cancelled${reason ? `: ${reason}` : ''}.`,
    );
  }

  function registerPatient(input: RegisterPatientInput): Patient {
    const parsed = patientSchema(today()).safeParse(input);
    if (!parsed.success) {
      validationFailed(
        parsed.error.issues.map((i) => ({ field: String(i.path[0]), code: 'INVALID', message: i.message })),
      );
    }
    const data = parsed.data;
    const errors: FieldError[] = [];
    const byEmail = state.patients.find((p) => p.email === data.email);
    if (byEmail)
      errors.push({
        field: 'email',
        code: 'ALREADY_REGISTERED',
        message: `This email is already registered (${byEmail.patientCode}).`,
        existingPatient: { id: byEmail.id, patientCode: byEmail.patientCode },
      });
    const byPhone = state.patients.find((p) => p.phone === data.phone);
    if (byPhone)
      errors.push({
        field: 'phone',
        code: 'ALREADY_REGISTERED',
        message: `This mobile number is already registered (${byPhone.patientCode}).`,
        existingPatient: { id: byPhone.id, patientCode: byPhone.patientCode },
      });
    if (errors.length) validationFailed(errors);
    state.counters.patient += 1;
    const patient: Patient = {
      id: uuid(),
      patientCode: `P${pad(state.counters.patient, 6)}`,
      ...data,
      createdAt: now().toISOString(),
    };
    state.patients.push(patient);
    return patient;
  }

  function book(patientId: string, doctorId: string, startTime: string): StoredAppointment {
    const patient = findPatient(patientId);
    const doctor = findDoctor(doctorId);
    const slot = checkSlot(doctor, startTime);
    const existing = state.appointments.find((a) => a.patientId === patientId && a.doctorId === doctorId && isUpcomingBooked(a));
    if (existing)
      fail('PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT', 'The patient already has an upcoming appointment with this doctor.', {
        existingAppointment: { id: existing.id, appointmentCode: existing.appointmentCode, startTime: existing.startTime },
      });
    state.counters.appointment += 1;
    const a: StoredAppointment = {
      id: uuid(),
      appointmentCode: `A${pad(state.counters.appointment, 6)}`,
      patientId,
      patientCode: patient.patientCode,
      patientName: `${patient.firstName} ${patient.lastName}`,
      doctorId,
      doctorCode: doctor.doctorCode,
      doctorName: doctor.name,
      startTime: slot.startTime,
      endTime: slot.endTime,
      status: 'BOOKED',
      cancellationReason: null,
      cancelledAt: null,
      rescheduleHistory: [],
      createdAt: now().toISOString(),
    };
    state.appointments.push(a);
    notify(
      'APPOINTMENT_BOOKED',
      a,
      `Appointment booked successfully for Patient ${a.patientCode} with Doctor ${a.doctorCode}.`,
    );
    return a;
  }

  function affectedBy(input: MarkDoctorUnavailableInput) {
    const probe: DoctorUnavailability = { id: '', createdAt: '', ...input, startTime: input.startTime ?? null, endTime: input.endTime ?? null };
    return state.appointments
      .filter((a) => a.doctorId === input.doctorId && isUpcomingBooked(a) && covers(probe, a.startTime))
      .sort((x, y) => x.startTime.localeCompare(y.startTime));
  }

  function validateSchedule(blocks: ScheduleBlockInput[]) {
    const errors: FieldError[] = [];
    blocks.forEach((b, i) => {
      const onGrid = (t: string) => /^([01]\d|2[0-3]):(00|30)$/.test(t);
      if (!onGrid(b.start) || !onGrid(b.end))
        errors.push({ field: `weeklySchedule.${i}.start`, code: 'INVALID', message: 'Times must be on :00 or :30.' });
      else if (b.end <= b.start)
        errors.push({ field: `weeklySchedule.${i}.end`, code: 'INVALID', message: 'End must be after start.' });
      blocks.forEach((o, j) => {
        if (j < i && o.day === b.day && b.start < o.end && o.start < b.end)
          errors.push({ field: `weeklySchedule.${i}.start`, code: 'OVERLAP', message: 'Blocks on the same day can’t overlap.' });
      });
    });
    if (errors.length) validationFailed(errors);
  }

  // ---- seed
  for (const [firstName, lastName, dateOfBirth, email, phone] of seedPatients) {
    state.counters.patient += 1;
    state.patients.push({
      id: uuid(),
      patientCode: `P${pad(state.counters.patient, 6)}`,
      firstName,
      lastName,
      dateOfBirth,
      email,
      phone,
      createdAt: now().toISOString(),
    });
  }
  {
    // A few appointments around today: upcoming, cancelled, and some past ones shown as Completed.
    const p = state.patients;
    const d = state.doctors;
    const firstFree = (doctor: Doctor, fromDay: number, skip = 0) => {
      for (let i = fromDay; i <= WINDOW_DAYS; i++) {
        const free = slotsFor(doctor, addDays(today(), i)).filter((s) => s.status === 'FREE');
        if (free.length > skip) return free[skip]!.startTime;
      }
      return null;
    };
    const plan: [number, number, number, number][] = [
      [0, 0, 1, 2],
      [1, 1, 1, 0],
      [2, 2, 2, 0],
      [4, 3, 2, 1],
      [5, 1, 3, 3],
      [6, 0, 4, 1],
    ];
    for (const [pi, di, day, skip] of plan) {
      const start = firstFree(d[di]!, day, skip);
      if (start) book(p[pi]!.id, d[di]!.id, start);
    }
    const toCancel = state.appointments[4];
    if (toCancel) cancel(toCancel, 'Patient request');
    // Past visits, written directly because booking rejects the past.
    [1, 2].forEach((daysAgo, i) => {
      const date = addDays(today(), -daysAgo);
      const startTime = zonedToUtc(date, i === 0 ? '10:00' : '09:30', TIME_ZONE);
      const patient = p[7 + i]!;
      const doctor = d[i]!;
      state.counters.appointment += 1;
      state.appointments.push({
        id: uuid(),
        appointmentCode: `A${pad(state.counters.appointment, 6)}`,
        patientId: patient.id,
        patientCode: patient.patientCode,
        patientName: `${patient.firstName} ${patient.lastName}`,
        doctorId: doctor.id,
        doctorCode: doctor.doctorCode,
        doctorName: doctor.name,
        startTime,
        endTime: new Date(new Date(startTime).getTime() + SLOT_MINUTES * 60_000).toISOString(),
        status: 'BOOKED',
        cancellationReason: null,
        cancelledAt: null,
        rescheduleHistory: [],
        createdAt: now().toISOString(),
      });
    });
  }

  const resolvers = {
    DateTime: passthrough('DateTime'),
    LocalDate: passthrough('LocalDate'),
    LocalTime: passthrough('LocalTime'),
    Query: {
      me: () => ({ ...staff(), roles: [state.role] }),
      clinic: () => ({ timeZone: TIME_ZONE, slotMinutes: SLOT_MINUTES, today: today(), lastBookableDate: lastBookable() }),
      patients: (_: unknown, args: { search?: string | null; page?: number; pageSize?: number }) => {
        const q = args.search?.trim().toLowerCase();
        const list = state.patients
          .filter(
            (p) =>
              !q ||
              p.firstName.toLowerCase().includes(q) ||
              p.lastName.toLowerCase().includes(q) ||
              p.patientCode.toLowerCase() === q,
          )
          .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
        return paginate(list, args.page, args.pageSize);
      },
      patient: (_: unknown, { id }: { id: string }) => state.patients.find((p) => p.id === id) ?? null,
      doctors: () => [...state.doctors].filter((d) => d.active).sort((a, b) => a.name.localeCompare(b.name)),
      doctor: (_: unknown, { id }: { id: string }) => state.doctors.find((d) => d.id === id) ?? null,
      doctorAvailability: (_: unknown, args: { doctorId: string; from?: string | null; to?: string | null }): DayAvailability[] => {
        const doctor = findDoctor(args.doctorId);
        const from = args.from && args.from > today() ? args.from : today();
        const to = args.to && args.to < lastBookable() ? args.to : lastBookable();
        const days: DayAvailability[] = [];
        for (let date = from; date <= to; date = addDays(date, 1)) {
          const slots = slotsFor(doctor, date);
          days.push({ date, freeCount: slots.filter((s) => s.status === 'FREE').length, slots });
        }
        return days;
      },
      doctorUnavailability: (_: unknown, { doctorId }: { doctorId: string }) => {
        requireAdmin();
        return state.unavailability
          .filter((u) => u.doctorId === doctorId && u.date >= today())
          .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
      },
      appointmentsAffectedByUnavailability: (_: unknown, { input }: { input: MarkDoctorUnavailableInput }) => {
        requireAdmin();
        return affectedBy(input);
      },
      appointments: (
        _: unknown,
        args: { filter?: AppointmentFilter | null; sort?: 'ASC' | 'DESC'; page?: number; pageSize?: number },
      ) => {
        const f = args.filter ?? {};
        const q = f.search?.trim().toLowerCase();
        const list = state.appointments
          .filter((a) => {
            const date = localDateOf(a.startTime, TIME_ZONE);
            if (f.dateFrom && date < f.dateFrom) return false;
            if (f.dateTo && date > f.dateTo) return false;
            if (f.doctorId && a.doctorId !== f.doctorId) return false;
            if (f.statuses?.length && !f.statuses.includes(a.status)) return false;
            if (
              q &&
              !a.patientName.toLowerCase().includes(q) &&
              a.appointmentCode.toLowerCase() !== q &&
              a.patientCode.toLowerCase() !== q
            )
              return false;
            return true;
          })
          .sort((a, b) => (args.sort === 'DESC' ? -1 : 1) * a.startTime.localeCompare(b.startTime));
        return paginate(list, args.page, args.pageSize);
      },
      appointment: (_: unknown, { id }: { id: string }) => state.appointments.find((a) => a.id === id) ?? null,
      notifications: (_: unknown, args: { type?: NotificationType | null; page?: number; pageSize?: number }) => {
        requireAdmin();
        return paginate(
          state.notifications.filter((n) => !args.type || n.type === args.type),
          args.page,
          args.pageSize,
        );
      },
      staff: (_: unknown, args: { search?: string | null; page?: number; pageSize?: number }) => {
        requireAdmin();
        const q = args.search?.trim().toLowerCase();
        const list = state.staff
          .filter(
            (s) =>
              !q ||
              `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
              s.staffCode.toLowerCase() === q ||
              s.email === q,
          )
          .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
        return paginate(list, args.page, args.pageSize);
      },
    },
    Mutation: {
      registerPatient: (_: unknown, { input }: { input: RegisterPatientInput }) => registerPatient(input),
      bookAppointment: (_: unknown, { input }: { input: { patientId: string; doctorId: string; startTime: string } }) =>
        book(input.patientId, input.doctorId, input.startTime),
      rescheduleAppointment: (_: unknown, { input }: { input: { appointmentId: string; newStartTime: string } }) => {
        const a = findAppointment(input.appointmentId);
        if (!isUpcomingBooked(a)) fail('APPOINTMENT_NOT_CHANGEABLE', 'Only an upcoming booked appointment can be moved.');
        const slot = checkSlot(findDoctor(a.doctorId), input.newStartTime, a.id);
        a.rescheduleHistory = [...a.rescheduleHistory, { fromStart: a.startTime, toStart: slot.startTime, at: now().toISOString(), by: staffRef() }];
        a.startTime = slot.startTime;
        a.endTime = slot.endTime;
        notify(
          'APPOINTMENT_RESCHEDULED',
          a,
          `Appointment ${a.appointmentCode} for Patient ${a.patientCode} with Doctor ${a.doctorCode} was rescheduled.`,
        );
        return a;
      },
      cancelAppointment: (_: unknown, { input }: { input: { appointmentId: string; reason?: string | null } }) => {
        const a = findAppointment(input.appointmentId);
        if (!isUpcomingBooked(a)) fail('APPOINTMENT_NOT_CHANGEABLE', 'Only an upcoming booked appointment can be cancelled.');
        const reason = input.reason?.trim() || null;
        if (reason && reason.length > 200)
          validationFailed([{ field: 'reason', code: 'INVALID', message: 'Reason can be at most 200 characters.' }]);
        cancel(a, reason);
        return a;
      },
      updateDoctorSchedule: (_: unknown, { input }: { input: { doctorId: string; weeklySchedule: ScheduleBlockInput[] } }) => {
        requireAdmin();
        const doctor = findDoctor(input.doctorId);
        validateSchedule(input.weeklySchedule);
        doctor.weeklySchedule = [...input.weeklySchedule].sort(
          (a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.start.localeCompare(b.start),
        );
        return doctor;
      },
      markDoctorUnavailable: (_: unknown, { input }: { input: MarkDoctorUnavailableInput }) => {
        requireAdmin();
        findDoctor(input.doctorId);
        const errors: FieldError[] = [];
        if (input.date < today()) errors.push({ field: 'date', code: 'INVALID', message: 'Pick today or a later date.' });
        if (!input.reason.trim() || input.reason.length > 200)
          errors.push({ field: 'reason', code: input.reason.trim() ? 'INVALID' : 'REQUIRED', message: 'Enter a reason of 1 to 200 characters.' });
        if (!!input.startTime !== !!input.endTime || (input.startTime && input.endTime && input.endTime <= input.startTime))
          errors.push({ field: 'endTime', code: 'INVALID', message: 'End must be after start.' });
        if (errors.length) validationFailed(errors);
        const cancelled = affectedBy(input);
        const unavailability: DoctorUnavailability = {
          id: uuid(),
          doctorId: input.doctorId,
          date: input.date,
          startTime: input.startTime ?? null,
          endTime: input.endTime ?? null,
          reason: input.reason.trim(),
          createdAt: now().toISOString(),
        };
        state.unavailability.push(unavailability);
        cancelled.forEach((a) => cancel(a, 'Doctor unavailable'));
        return { unavailability, cancelledAppointments: cancelled };
      },
      removeDoctorUnavailability: (_: unknown, { id }: { id: string }) => {
        requireAdmin();
        const i = state.unavailability.findIndex((u) => u.id === id);
        if (i < 0) fail('UNAVAILABILITY_NOT_FOUND', 'Time off not found.');
        state.unavailability.splice(i, 1);
        return id;
      },
      createStaff: (_: unknown, { input }: { input: CreateStaffInput }) => {
        requireAdmin();
        const parsed = staffSchema(today()).safeParse({ ...input, experienceYears: String(input.experienceYears) });
        if (!parsed.success)
          validationFailed(parsed.error.issues.map((i) => ({ field: String(i.path[0]), code: 'INVALID', message: i.message })));
        if (state.staff.some((s) => s.email === parsed.data.email))
          validationFailed([
            { field: 'email', code: 'ALREADY_REGISTERED', message: 'Another login already uses this email address.' },
          ]);
        state.counters.staff += 1;
        const created: StaffMember = { id: uuid(), staffCode: `S${pad(state.counters.staff, 4)}`, ...parsed.data, active: true };
        state.staff.push(created);
        return { staff: created, temporaryPassword: 'mock-temporary-password' };
      },
      setStaffRole: (_: unknown, { input }: { input: { staffId: string; role: Role } }) => {
        requireAdmin();
        const person = findOtherStaff(input.staffId);
        person.role = input.role;
        return person;
      },
      setStaffActive: (_: unknown, { input }: { input: { staffId: string; active: boolean } }) => {
        requireAdmin();
        const person = findOtherStaff(input.staffId);
        person.active = input.active;
        return person;
      },
    },
  };

  const schema = makeExecutableSchema({ typeDefs, resolvers });

  return {
    schema,
    state,
    latencyMs: options.latencyMs ?? 0,
    setRole(role: Role) {
      state.role = role;
    },
  };
}

export type MockBackend = ReturnType<typeof createMockBackend>;
