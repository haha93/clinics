import { randomUUID } from 'node:crypto';
import {
  AppointmentEventType,
  ErrorCode,
  type Appointment,
  type BookAppointmentInput,
  type CancelAppointmentInput,
  type RescheduleAppointmentInput,
} from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongodb';
import { ClinicTime } from '../common/clinic-time.js';
import { ClinicError, FieldErrors, notFound } from '../common/errors.js';
import { Database, duplicateKeyFields } from '../database/database.js';
import type { AppointmentDoc, DoctorDoc } from '../database/documents.js';
import { overlaps, slotsOn, unavailableRange, type TimeRange } from '../doctors/slots.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { AppointmentMapper, eventPayload } from './appointment-mapper.js';

const MAX_REASON_LENGTH = 200;

/** The concurrency design is explained in docs/database-design.md. */
@Injectable()
export class AppointmentsService {
  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
    private readonly outbox: OutboxService,
    private readonly mapper: AppointmentMapper,
  ) {}

  async book(input: BookAppointmentInput, staffId: string): Promise<Appointment> {
    const start = new Date(input.startTime);
    const id = randomUUID();
    let code: string | undefined;

    const booked = await this.changeSlot(async (session) => {
      const patient = await this.database.patients.findOne({ _id: input.patientId }, { session });
      if (!patient) throw notFound.patient();
      const doctor = await this.activeDoctor(input.doctorId, session);

      await this.lock(patient._id, doctor._id, start, session);
      const slot = await this.requireFreeSlot(doctor, start, session);
      await this.requireNoOtherUpcoming(patient._id, doctor._id, session);

      // Taken once, however many times the transaction is re-run.
      code ??= await this.database.nextCode('appointment');
      const now = this.time.now();
      const appointment: AppointmentDoc = {
        _id: id,
        appointmentCode: code,
        patientId: patient._id,
        patientCode: patient.patientCode,
        patientName: `${patient.firstName} ${patient.lastName}`,
        doctorId: doctor._id,
        doctorCode: doctor.doctorCode,
        doctorName: doctor.name,
        startTime: slot.start,
        endTime: slot.end,
        status: 'BOOKED',
        cancellationReason: null,
        rescheduleHistory: [],
        createdBy: staffId,
        cancelledBy: null,
        createdAt: now,
        updatedAt: now,
        cancelledAt: null,
      };
      await this.database.appointments.insertOne(appointment, { session });
      await this.outbox.add(
        [{ eventType: AppointmentEventType.BOOKED, aggregateId: id, payload: eventPayload(appointment) }],
        session,
      );
      return appointment;
    });
    return this.mapper.toOne(booked);
  }

  async reschedule(input: RescheduleAppointmentInput, staffId: string): Promise<Appointment> {
    const newStart = new Date(input.newStartTime);

    const moved = await this.changeSlot(async (session) => {
      const current = await this.changeable(input.appointmentId, session);
      if (current.startTime.getTime() === newStart.getTime()) {
        throw slotNotAvailable('The appointment is already at this time.');
      }
      const doctor = await this.activeDoctor(current.doctorId, session);

      await this.lock(current.patientId, doctor._id, newStart, session);
      const slot = await this.requireFreeSlot(doctor, newStart, session);
      await this.requireNoOtherUpcoming(current.patientId, doctor._id, session, current._id);

      const now = this.time.now();
      const appointment = await this.database.appointments.findOneAndUpdate(
        { _id: current._id },
        {
          $set: { startTime: slot.start, endTime: slot.end, updatedAt: now },
          $push: { rescheduleHistory: { fromStart: current.startTime, toStart: slot.start, at: now, by: staffId } },
        },
        { returnDocument: 'after', session },
      );
      await this.outbox.add(
        [
          {
            eventType: AppointmentEventType.RESCHEDULED,
            aggregateId: current._id,
            payload: { ...eventPayload(appointment!), previousStartTime: current.startTime.toISOString() },
          },
        ],
        session,
      );
      return appointment!;
    });
    return this.mapper.toOne(moved);
  }

  async cancel(input: CancelAppointmentInput, staffId: string): Promise<Appointment> {
    const reason = input.reason?.trim() || null;
    const errors = new FieldErrors();
    if (reason && reason.length > MAX_REASON_LENGTH) {
      errors.add('reason', `The reason can have at most ${MAX_REASON_LENGTH} characters.`);
    }
    errors.throwIfAny();

    const cancelled = await this.database.transaction(async (session) => {
      const current = await this.changeable(input.appointmentId, session);
      return this.cancelInTransaction(current, reason, staffId, session);
    });
    return this.mapper.toOne(cancelled);
  }

  /** Also used when a doctor becomes unavailable. */
  async cancelInTransaction(
    current: AppointmentDoc,
    reason: string | null,
    staffId: string,
    session: ClientSession,
  ): Promise<AppointmentDoc> {
    const now = this.time.now();
    const appointment = await this.database.appointments.findOneAndUpdate(
      { _id: current._id },
      {
        $set: {
          status: 'CANCELLED',
          cancellationReason: reason,
          cancelledBy: staffId,
          cancelledAt: now,
          updatedAt: now,
        },
      },
      { returnDocument: 'after', session },
    );
    await this.outbox.add(
      [
        {
          eventType: AppointmentEventType.CANCELLED,
          aggregateId: current._id,
          payload: { ...eventPayload(appointment!), cancellationReason: reason },
        },
      ],
      session,
    );
    return appointment!;
  }

  /** Runs a transaction that takes a slot. The unique index has the last word on who gets it. */
  private async changeSlot(work: (session: ClientSession) => Promise<AppointmentDoc>) {
    try {
      return await this.database.transaction(work);
    } catch (error) {
      const fields = duplicateKeyFields(error);
      if (fields?.includes('doctorId') && fields.includes('startTime')) throw slotAlreadyBooked();
      throw error;
    }
  }

  private async lock(patientId: string, doctorId: string, start: Date, session: ClientSession) {
    await this.database.lockPatientDoctor(patientId, doctorId, session);
    await this.database.lockDoctorDay(doctorId, this.time.dateOf(start), session);
  }

  private async activeDoctor(id: string, session: ClientSession): Promise<DoctorDoc> {
    const doctor = await this.database.doctors.findOne({ _id: id, active: true }, { session });
    if (!doctor) throw notFound.doctor();
    return doctor;
  }

  private async changeable(id: string, session: ClientSession): Promise<AppointmentDoc> {
    const appointment = await this.database.appointments.findOne({ _id: id }, { session });
    if (!appointment) throw notFound.appointment();
    if (appointment.status !== 'BOOKED' || appointment.startTime <= this.time.now()) {
      throw new ClinicError(ErrorCode.APPOINTMENT_NOT_CHANGEABLE, 'Only an upcoming booked appointment can be changed.');
    }
    return appointment;
  }

  private async requireFreeSlot(doctor: DoctorDoc, start: Date, session: ClientSession): Promise<TimeRange> {
    if (start <= this.time.now()) throw slotNotAvailable('This time has already passed.');
    const date = this.time.dateOf(start);
    if (date > this.time.lastBookableDate()) throw slotNotAvailable('This date is too far ahead to book.');

    const slot = slotsOn(date, doctor.weeklySchedule, this.time).find(
      (candidate) => candidate.start.getTime() === start.getTime(),
    );
    if (!slot) throw slotNotAvailable('The doctor does not work at this time.');

    const timeOff = await this.database.unavailability.find({ doctorId: doctor._id, date }, { session }).toArray();
    if (timeOff.some((record) => overlaps(slot, unavailableRange(record, this.time)))) {
      throw slotNotAvailable('The doctor is unavailable at this time.');
    }

    const taken = await this.database.appointments.findOne(
      { doctorId: doctor._id, startTime: start, status: 'BOOKED' },
      { session },
    );
    if (taken) throw slotAlreadyBooked();
    return slot;
  }

  private async requireNoOtherUpcoming(patientId: string, doctorId: string, session: ClientSession, exceptId?: string) {
    const existing = await this.database.appointments.findOne(
      {
        patientId,
        doctorId,
        status: 'BOOKED',
        startTime: { $gt: this.time.now() },
        ...(exceptId && { _id: { $ne: exceptId } }),
      },
      { session },
    );
    if (existing) {
      throw new ClinicError(
        ErrorCode.PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT,
        'This patient already has an upcoming appointment with this doctor.',
        {
          existingAppointment: {
            id: existing._id,
            appointmentCode: existing.appointmentCode,
            startTime: existing.startTime.toISOString(),
          },
        },
      );
    }
  }
}

const slotNotAvailable = (message: string) => new ClinicError(ErrorCode.SLOT_NOT_AVAILABLE, message);
const slotAlreadyBooked = () =>
  new ClinicError(ErrorCode.SLOT_ALREADY_BOOKED, 'This time was just taken. Pick another one.');
