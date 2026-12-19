import { PubSubNames, type AppointmentEvent } from '@clinic/contracts';
import { PubSub, type Topic } from '@google-cloud/pubsub';
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { ClinicConfig } from '../config.js';

const PUBLISH_TIMEOUT_MS = 10_000;

@Injectable()
export class EventPublisher implements OnApplicationShutdown {
  private readonly pubsub: PubSub;
  private readonly topic: Topic;

  constructor(config: ClinicConfig) {
    this.pubsub = new PubSub({ projectId: config.pubsubProjectId });
    // The relay publishes one event at a time, so there is nothing to batch.
    this.topic = this.pubsub.topic(PubSubNames.topic, {
      batching: { maxMessages: 1 },
      gaxOpts: { timeout: PUBLISH_TIMEOUT_MS },
    });
  }

  /** Resolves once Pub/Sub has accepted the event. */
  async publish(event: AppointmentEvent): Promise<void> {
    await this.topic.publishMessage({
      json: event,
      attributes: { eventType: event.eventType, eventVersion: String(event.eventVersion) },
    });
  }

  async onApplicationShutdown() {
    await this.pubsub.close();
  }
}
