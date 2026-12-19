import { randomUUID } from 'node:crypto';
import {
  FieldErrorCode,
  type Appointment,
  type MarkDoctorUnavailableInput,
  type MarkDoctorUnavailableResult,
} from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongodb';
import { ClinicTime, isCalendarDate } from '../common/clinic-time.js';
import { FieldErrors, notFound } from '../common/errors.js';
import { Database } from '../database/database.js';
import type { AppointmentDoc, UnavailabilityDoc } from '../database/documents.js';
import { toUnavailability } from '../doctors/doctors.service.js';
import { checkTimeRange } from '../doctors/schedule-input.js';
import { unavailableRange } from '../doctors/slots.js';
import { AppointmentMapper } from './appointment-mapper.js';
import { AppointmentsService } from './appointments.service.js';

const CANCELLATION_REASON = 'Doctor unavailable';
const MAX_REASON_LENGTH = 200;

type Period = Pick<UnavailabilityDoc, 'doctorId' | 'date' | 'startTime' | 'endTime'>;

/** Lives with appointments because marking time off cancels them. */
@Injectable()
export class UnavailabilityService {
  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
    private readonly appointments: AppointmentsService,
    private readonly mapper: AppointmentMapper,
  ) {}

  async preview(input: MarkDoctorUnavailableInput): Promise<Appointment[]> {
    const errors = new FieldErrors();
    const period = this.parsePeriod(input, errors);
    // The reason is not checked: the preview is shown before it is typed.
    errors.throwIfAny();
    await this.requireDoctor(period.doctorId);
    return this.mapper.toMany(await this.affectedBy(period));
  }

  async mark(input: MarkDoctorUnavailableInput, staffId: string): Promise<MarkDoctorUnavailableResult> {
    const errors = new FieldErrors();
    const period = this.parsePeriod(input, errors);
    const reason = input.reason.trim();
    if (!reason) errors.add('reason', 'A reason is required.', FieldErrorCode.REQUIRED);
    else if (reason.length > MAX_REASON_LENGTH) {
      errors.add('reason', `The reason can have at most ${MAX_REASON_LENGTH} characters.`);
    }
    errors.throwIfAny();

    const record: UnavailabilityDoc = {
      _id: randomUUID(),
      ...period,
      reason,
      createdBy: staffId,
      createdAt: this.time.now(),
    };
    const cancelled = await this.database.transaction(async (session) => {
      await this.requireDoctor(period.doctorId, session);
      await this.database.lockDoctorDay(period.doctorId, period.date, session);
      await this.database.unavailability.insertOne(record, { session });
      const result: AppointmentDoc[] = [];
      for (const appointment of await this.affectedBy(period, session)) {
        result.push(await this.appointments.cancelInTransaction(appointment, CANCELLATION_REASON, staffId, session));
      }
      return result;
    });
    return {
      unavailability: toUnavailability(record),
      cancelledAppointments: await this.mapper.toMany(cancelled),
    };
  }

  private affectedBy(period: Period, session?: ClientSession): Promise<AppointmentDoc[]> {
    const { start, end } = unavailableRange(period, this.time);
    return this.database.appointments
      .find(
        {
          doctorId: period.doctorId,
          status: 'BOOKED',
          // An appointment that has started already happened, so it is left alone.
          startTime: { $lt: end, $gt: this.time.now() },
          endTime: { $gt: start },
        },
        { session },
      )
      .sort({ startTime: 1 })
      .toArray();
  }

  private async requireDoctor(id: string, session?: ClientSession) {
    if (!(await this.database.doctors.findOne({ _id: id }, { session }))) throw notFound.doctor();
  }

  private parsePeriod(input: MarkDoctorUnavailableInput, errors: FieldErrors): Period {
    const startTime = input.startTime || null;
    const endTime = input.endTime || null;
    if (!isCalendarDate(input.date)) errors.add('date', 'Enter a valid date.');
    else if (input.date < this.time.today()) errors.add('date', 'The date can’t be in the past.');

    if (startTime && endTime) checkTimeRange(startTime, endTime, errors, 'startTime', 'endTime');
    else if (startTime) errors.add('endTime', 'Add an end time, or clear both for the whole day.', FieldErrorCode.REQUIRED);
    else if (endTime) errors.add('startTime', 'Add a start time, or clear both for the whole day.', FieldErrorCode.REQUIRED);
    return { doctorId: input.doctorId, date: input.date, startTime, endTime };
  }
}
