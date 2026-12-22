import { PubSubNames } from '@clinic/contracts';
import type { PubSub } from '@google-cloud/pubsub';

const ALREADY_EXISTS = 6;

async function createIfMissing(create: () => Promise<unknown>) {
  try {
    await create();
  } catch (error) {
    if ((error as { code?: number }).code !== ALREADY_EXISTS) throw error;
  }
}

/** Creates the topics and subscriptions. The emulator forgets them on restart. */
export async function ensureTopology(pubsub: PubSub) {
  const { topic, subscription, deadLetterTopic, deadLetterSubscription } = PubSubNames;

  await createIfMissing(() => pubsub.createTopic(topic));
  await createIfMissing(() => pubsub.createTopic(deadLetterTopic));
  await createIfMissing(() => pubsub.topic(deadLetterTopic).createSubscription(deadLetterSubscription));
  await createIfMissing(() =>
    pubsub.topic(topic).createSubscription(subscription, {
      ackDeadlineSeconds: 30,
      retryPolicy: { minimumBackoff: { seconds: 5 }, maximumBackoff: { seconds: 300 } },
      deadLetterPolicy: {
        deadLetterTopic: `projects/${pubsub.projectId}/topics/${deadLetterTopic}`,
        maxDeliveryAttempts: 5,
      },
    }),
  );
}
