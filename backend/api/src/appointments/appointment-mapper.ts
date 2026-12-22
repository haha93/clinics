import type { Appointment, AppointmentEventPayload } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import { Database } from '../database/database.js';
import type { AppointmentDoc } from '../database/documents.js';

@Injectable()
export class AppointmentMapper {
  constructor(private readonly database: Database) {}

  async toOne(doc: AppointmentDoc): Promise<Appointment> {
    return (await this.toMany([doc]))[0]!;
  }

  /** Looks up the names for the reschedule history in one query. */
  async toMany(docs: AppointmentDoc[]): Promise<Appointment[]> {
    const staffIds = [...new Set(docs.flatMap((doc) => doc.rescheduleHistory.map((entry) => entry.by)))];
    const staff = staffIds.length ? await this.database.staff.find({ _id: { $in: staffIds } }).toArray() : [];
    const names = new Map(staff.map((person) => [person._id, `${person.firstName} ${person.lastName}`]));

    return docs.map((doc) => ({
      id: doc._id,
      appointmentCode: doc.appointmentCode,
      patientId: doc.patientId,
      patientCode: doc.patientCode,
      patientName: doc.patientName,
      doctorId: doc.doctorId,
      doctorCode: doc.doctorCode,
      doctorName: doc.doctorName,
      startTime: doc.startTime.toISOString(),
      endTime: doc.endTime.toISOString(),
      status: doc.status,
      cancellationReason: doc.cancellationReason,
      cancelledAt: doc.cancelledAt?.toISOString() ?? null,
      rescheduleHistory: doc.rescheduleHistory.map((entry) => ({
        fromStart: entry.fromStart.toISOString(),
        toStart: entry.toStart.toISOString(),
        at: entry.at.toISOString(),
        by: { id: entry.by, name: names.get(entry.by) ?? 'Former staff member' },
      })),
      createdAt: doc.createdAt.toISOString(),
    }));
  }
}

export function eventPayload(doc: AppointmentDoc): AppointmentEventPayload {
  return {
    appointmentId: doc._id,
    appointmentCode: doc.appointmentCode,
    patientId: doc.patientId,
    patientCode: doc.patientCode,
    doctorId: doc.doctorId,
    doctorCode: doc.doctorCode,
    startTime: doc.startTime.toISOString(),
    endTime: doc.endTime.toISOString(),
  };
}
