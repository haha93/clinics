import { PubSubNames } from '@clinic/contracts';
import type { Message, PubSub, Subscription } from '@google-cloud/pubsub';
import { MongoServerError, type Collection, type Db } from 'mongodb';
import { parseEvent, toNotification, type NotificationDoc } from './notification.js';

const DUPLICATE_KEY = 11000;

export class NotificationConsumer {
  private readonly notifications: Collection<NotificationDoc>;

  constructor(
    db: Db,
    private readonly timeZone: string,
  ) {
    this.notifications = db.collection('notifications');
  }

  async ensureIndexes() {
    await this.notifications.createIndexes([
      // Makes the consumer idempotent: a second copy of an event cannot be saved.
      { key: { eventId: 1 }, unique: true },
      { key: { appointmentId: 1 } },
      { key: { createdAt: -1 } },
    ]);
  }

  /** Records the notification once. Returns false when the event was already handled. */
  async handle(data: string): Promise<boolean> {
    const notification = toNotification(parseEvent(data), this.timeZone);
    try {
      await this.notifications.insertOne(notification);
      return true;
    } catch (error) {
      if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) return false;
      throw error;
    }
  }

  start(pubsub: PubSub): Subscription {
    const subscription = pubsub.subscription(PubSubNames.subscription);
    subscription.on('message', (message: Message) => void this.receive(message));
    subscription.on('error', (error) => {
      // The client has already retried what it can. Exit so that the process is restarted.
      console.error('The subscription failed', error);
      process.exit(1);
    });
    return subscription;
  }

  /**
   * A failed message is returned to Pub/Sub, which retries it with backoff and
   * moves it to the dead-letter topic after the limit set in topology.ts.
   */
  private async receive(message: Message) {
    try {
      const added = await this.handle(message.data.toString());
      message.ack();
      console.log(`${added ? 'Recorded' : 'Ignored duplicate'} message ${message.id}`);
    } catch (error) {
      message.nack();
      const reason = error instanceof Error ? error.message : error;
      console.error(`Message ${message.id} failed (delivery ${message.deliveryAttempt}): ${reason}`);
    }
  }
}
