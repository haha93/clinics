import { SortDirection, type Appointment, type AppointmentPage, type QueryAppointmentsArgs } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import { ClinicTime, isCalendarDate } from '../common/clinic-time.js';
import { FieldErrors } from '../common/errors.js';
import { Paging } from '../common/paging.js';
import { searchTerms } from '../common/text-search.js';
import { Database } from '../database/database.js';
import type { AppointmentDoc } from '../database/documents.js';
import { AppointmentMapper } from './appointment-mapper.js';

@Injectable()
export class AppointmentsQuery {
  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
    private readonly mapper: AppointmentMapper,
  ) {}

  async find(id: string): Promise<Appointment | null> {
    const doc = await this.database.appointments.findOne({ _id: id });
    return doc && this.mapper.toOne(doc);
  }

  async list({ filter, sort, page, pageSize }: QueryAppointmentsArgs): Promise<AppointmentPage> {
    const paging = new Paging(page, pageSize);
    const query = this.toMongoFilter(filter ?? {});
    const direction = sort === SortDirection.DESC ? -1 : 1;
    const [docs, total] = await Promise.all([
      this.database.appointments
        .find(query)
        .sort({ startTime: direction, _id: direction })
        .skip(paging.skip)
        .limit(paging.pageSize)
        .toArray(),
      this.database.appointments.countDocuments(query),
    ]);
    return { items: await this.mapper.toMany(docs), pageInfo: paging.info(total) };
  }

  private toMongoFilter(filter: NonNullable<QueryAppointmentsArgs['filter']>): Filter<AppointmentDoc> {
    const { dateFrom, dateTo, doctorId, statuses, search } = filter;
    const errors = new FieldErrors();
    if (dateFrom && !isCalendarDate(dateFrom)) errors.add('dateFrom', 'Enter a valid date.');
    if (dateTo && !isCalendarDate(dateTo)) errors.add('dateTo', 'Enter a valid date.');
    errors.throwIfAny();

    const conditions: Filter<AppointmentDoc>[] = [];
    if (dateFrom) conditions.push({ startTime: { $gte: this.time.dayRange(dateFrom).start } });
    if (dateTo) conditions.push({ startTime: { $lt: this.time.dayRange(dateTo).end } });
    if (doctorId) conditions.push({ doctorId });
    if (statuses) conditions.push({ status: { $in: statuses } });

    const terms = searchTerms(search ?? '');
    if (terms.length > 0) {
      const code = search!.trim().toUpperCase();
      conditions.push({
        $or: [
          { appointmentCode: code },
          { patientCode: code },
          { $and: terms.map((term) => ({ patientName: term })) },
        ],
      });
    }
    return conditions.length > 0 ? { $and: conditions } : {};
  }
}
