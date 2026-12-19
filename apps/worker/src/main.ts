import { PubSub } from '@google-cloud/pubsub';
import { MongoClient } from 'mongodb';
import { ensureTopology } from './topology.js';

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI is not set');

const pubsub = new PubSub({ projectId: process.env.PUBSUB_PROJECT_ID });
const mongo = await new MongoClient(uri).connect();
await ensureTopology(pubsub);

// Skeleton: it does not subscribe yet, so events wait in the subscription instead of being lost.
console.log('Worker connected to MongoDB and Pub/Sub. No consumer yet.');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await Promise.all([mongo.close(), pubsub.close()]);
    process.exit(0);
  });
}
