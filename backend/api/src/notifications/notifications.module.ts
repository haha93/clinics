import type { NotificationPage, QueryNotificationsArgs } from '@clinic/contracts';
import { Module } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { AdminOnly } from '../auth/access.js';
import { Paging } from '../common/paging.js';
import { Database } from '../database/database.js';

/** Read side only. backend/worker writes the records. */
@Resolver()
export class NotificationsResolver {
  constructor(private readonly database: Database) {}

  @Query()
  @AdminOnly()
  async notifications(@Args() { type, page, pageSize }: QueryNotificationsArgs): Promise<NotificationPage> {
    const paging = new Paging(page, pageSize);
    const filter = type ? { type } : {};
    const [docs, total] = await Promise.all([
      this.database.notifications
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(paging.skip)
        .limit(paging.pageSize)
        .toArray(),
      this.database.notifications.countDocuments(filter),
    ]);
    return {
      items: docs.map((doc) => ({
        id: doc._id,
        type: doc.type,
        appointmentId: doc.appointmentId,
        appointmentCode: doc.appointmentCode,
        patientCode: doc.patientCode,
        doctorCode: doc.doctorCode,
        message: doc.message,
        createdAt: doc.createdAt.toISOString(),
      })),
      pageInfo: paging.info(total),
    };
  }
}

@Module({ providers: [NotificationsResolver] })
export class NotificationsModule {}
