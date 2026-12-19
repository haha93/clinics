import { randomUUID } from 'node:crypto';
import type { AppointmentEvent } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongodb';
import { ClinicTime } from '../common/clinic-time.js';
import { Database } from '../database/database.js';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewEvent = DistributiveOmit<AppointmentEvent, 'eventId' | 'eventVersion' | 'occurredAt'>;

@Injectable()
export class OutboxService {
  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
  ) {}

  /** Saves events in the caller's transaction. The relay publishes them after the commit. */
  async add(events: NewEvent[], session: ClientSession) {
    if (events.length === 0) return;
    await this.database.outbox.insertMany(
      events.map(({ eventType, aggregateId, payload }) => ({
        _id: randomUUID(),
        eventType,
        eventVersion: 1 as const,
        aggregateId,
        payload,
        status: 'PENDING' as const,
        attempts: 0,
        // The relay compares this with the real time, not with the clinic clock.
        nextAttemptAt: new Date(),
        lastError: null,
        createdAt: this.time.now(),
        publishedAt: null,
      })),
      { session },
    );
  }
}
