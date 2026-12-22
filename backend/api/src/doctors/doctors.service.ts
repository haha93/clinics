import {
  SlotStatus,
  type DayAvailability,
  type Doctor,
  type DoctorUnavailability,
  type UpdateDoctorScheduleInput,
} from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import { ClinicTime, isCalendarDate } from '../common/clinic-time.js';
import { FieldErrors, notFound } from '../common/errors.js';
import { Database } from '../database/database.js';
import type { DoctorDoc, UnavailabilityDoc } from '../database/documents.js';
import { parseSchedule } from './schedule-input.js';
import { datesBetween, overlaps, slotsOn, unavailableRange } from './slots.js';

@Injectable()
export class DoctorsService {
  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
  ) {}

  async list(): Promise<Doctor[]> {
    const doctors = await this.database.doctors.find({ active: true }).sort({ name: 1 }).toArray();
    return doctors.map(toDoctor);
  }

  async find(id: string): Promise<Doctor | null> {
    const doctor = await this.database.doctors.findOne({ _id: id });
    return doctor && toDoctor(doctor);
  }

  async updateSchedule(input: UpdateDoctorScheduleInput, staffId: string): Promise<Doctor> {
    const weeklySchedule = parseSchedule(input.weeklySchedule);
    const doctor = await this.database.doctors.findOneAndUpdate(
      { _id: input.doctorId },
      { $set: { weeklySchedule, updatedBy: staffId, updatedAt: this.time.now() } },
      { returnDocument: 'after' },
    );
    if (!doctor) throw notFound.doctor();
    return toDoctor(doctor);
  }

  async upcomingUnavailability(doctorId: string): Promise<DoctorUnavailability[]> {
    const records = await this.database.unavailability
      .find({ doctorId, date: { $gte: this.time.today() } })
      .sort({ date: 1, startTime: 1, _id: 1 })
      .toArray();
    return records.map(toUnavailability);
  }

  async removeUnavailability(id: string): Promise<string> {
    const { deletedCount } = await this.database.unavailability.deleteOne({ _id: id });
    if (deletedCount === 0) throw notFound.unavailability();
    return id;
  }

  async availability(doctorId: string, from?: string | null, to?: string | null): Promise<DayAvailability[]> {
    const errors = new FieldErrors();
    if (from && !isCalendarDate(from)) errors.add('from', 'Enter a valid date.');
    if (to && !isCalendarDate(to)) errors.add('to', 'Enter a valid date.');
    errors.throwIfAny();

    const doctor = await this.database.doctors.findOne({ _id: doctorId, active: true });
    if (!doctor) throw notFound.doctor();

    const today = this.time.today();
    const last = this.time.lastBookableDate();
    const first = from && from > today ? from : today;
    const until = to && to < last ? to : last;
    if (first > until) return [];

    const [timeOff, booked] = await Promise.all([
      this.database.unavailability.find({ doctorId, date: { $gte: first, $lte: until } }).toArray(),
      this.database.appointments
        .find({
          doctorId,
          status: 'BOOKED',
          startTime: { $gte: this.time.dayRange(first).start, $lt: this.time.dayRange(until).end },
        })
        .project<{ startTime: Date }>({ startTime: 1 })
        .toArray(),
    ]);
    const offRanges = timeOff.map((record) => unavailableRange(record, this.time));
    const bookedStarts = new Set(booked.map(({ startTime }) => startTime.getTime()));
    const now = this.time.now();

    return datesBetween(first, until).map((date) => {
      const slots = slotsOn(date, doctor.weeklySchedule, this.time).map((slot) => {
        let status: SlotStatus = SlotStatus.FREE;
        if (slot.start <= now) status = SlotStatus.PAST;
        else if (bookedStarts.has(slot.start.getTime())) status = SlotStatus.BOOKED;
        else if (offRanges.some((range) => overlaps(slot, range))) status = SlotStatus.UNAVAILABLE;
        return { startTime: slot.start.toISOString(), endTime: slot.end.toISOString(), status };
      });
      return { date, freeCount: slots.filter(({ status }) => status === SlotStatus.FREE).length, slots };
    });
  }
}

function toDoctor(doc: DoctorDoc): Doctor {
  return {
    id: doc._id,
    doctorCode: doc.doctorCode,
    name: doc.name,
    specialization: doc.specialization,
    active: doc.active,
    weeklySchedule: doc.weeklySchedule,
  };
}

export function toUnavailability(doc: UnavailabilityDoc): DoctorUnavailability {
  return {
    id: doc._id,
    doctorId: doc.doctorId,
    date: doc.date,
    startTime: doc.startTime,
    endTime: doc.endTime,
    reason: doc.reason,
    createdAt: doc.createdAt.toISOString(),
  };
}
