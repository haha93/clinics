import { PubSub } from '@google-cloud/pubsub';
import { MongoClient } from 'mongodb';
import { NotificationConsumer } from './consumer.js';
import { ensureTopology } from './topology.js';

const { MONGODB_URI, PUBSUB_PROJECT_ID, CLINIC_TIMEZONE } = process.env;
if (!MONGODB_URI || !PUBSUB_PROJECT_ID) throw new Error('MONGODB_URI and PUBSUB_PROJECT_ID must be set');

const pubsub = new PubSub({ projectId: PUBSUB_PROJECT_ID });
const mongo = await new MongoClient(MONGODB_URI).connect();
const consumer = new NotificationConsumer(mongo.db(), CLINIC_TIMEZONE || 'Asia/Kolkata');
await consumer.ensureIndexes();
await ensureTopology(pubsub);
const subscription = consumer.start(pubsub);
console.log('Worker is waiting for appointment events');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    // Stop taking messages before closing the database they are saved to.
    await subscription.close();
    await Promise.all([mongo.close(), pubsub.close()]);
    process.exit(0);
  });
}
