import type { AppointmentEvent } from '@clinic/contracts';
import { Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { ClinicConfig } from '../config.js';
import { Database } from '../database/database.js';
import type { OutboxDoc } from '../database/documents.js';
import { EventPublisher } from './event-publisher.js';

/** Longer than a publish can take, so another replica does not pick up the same event. */
const CLAIM_MS = 60_000;
const MAX_BACKOFF_MS = 5 * 60_000;
/** About an hour and a half of retries. After that the event waits as FAILED for an operator. */
export const MAX_ATTEMPTS = 25;

export const backoffMs = (attempts: number) => Math.min(1000 * 2 ** (attempts - 1), MAX_BACKOFF_MS);

/**
 * Moves events from the outbox to Pub/Sub. Delivery is at least once: a crash between
 * publishing and marking sends the event again, and the worker ignores the copy.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly database: Database,
    private readonly publisher: EventPublisher,
    private readonly config: ClinicConfig,
  ) {}

  onApplicationBootstrap() {
    if (this.config.outboxPollMs > 0) this.schedule();
  }

  async beforeApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule() {
    this.timer = setTimeout(() => {
      this.running = this.drain()
        .catch((error: unknown) => this.logger.error('Could not read the outbox', error))
        .finally(() => {
          if (!this.stopped) this.schedule();
        });
    }, this.config.outboxPollMs);
  }

  /** Publishes everything that is due. */
  async drain() {
    while (!this.stopped) {
      const event = await this.claimNext();
      if (!event) return;
      await this.publish(event);
    }
  }

  /** Pushing nextAttemptAt forward hides the event from other replicas while this one sends it. */
  private claimNext(): Promise<OutboxDoc | null> {
    const now = new Date();
    return this.database.outbox.findOneAndUpdate(
      { status: 'PENDING', nextAttemptAt: { $lte: now } },
      { $set: { nextAttemptAt: new Date(now.getTime() + CLAIM_MS) }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
    );
  }

  private async publish(doc: OutboxDoc) {
    try {
      await this.publisher.publish(toEvent(doc));
    } catch (error) {
      const failed = doc.attempts >= MAX_ATTEMPTS;
      const reason = error instanceof Error ? error.message : String(error);
      this.logger[failed ? 'error' : 'warn'](
        `Event ${doc._id} was not published (attempt ${doc.attempts}${failed ? ', giving up' : ''}): ${reason}`,
      );
      await this.database.outbox.updateOne(
        { _id: doc._id, status: 'PENDING' },
        {
          $set: {
            status: failed ? 'FAILED' : 'PENDING',
            lastError: reason,
            nextAttemptAt: new Date(Date.now() + backoffMs(doc.attempts)),
          },
        },
      );
      return;
    }
    await this.database.outbox.updateOne(
      { _id: doc._id },
      { $set: { status: 'PUBLISHED', publishedAt: new Date(), lastError: null } },
    );
  }
}

function toEvent(doc: OutboxDoc): AppointmentEvent {
  return {
    eventId: doc._id,
    eventType: doc.eventType,
    eventVersion: doc.eventVersion,
    aggregateId: doc.aggregateId,
    occurredAt: doc.createdAt.toISOString(),
    payload: doc.payload,
  } as AppointmentEvent;
}
