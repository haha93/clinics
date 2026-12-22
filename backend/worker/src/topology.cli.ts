import { PubSub } from '@google-cloud/pubsub';
import { ensureTopology } from './topology.js';

const pubsub = new PubSub({ projectId: process.env.PUBSUB_PROJECT_ID });
await ensureTopology(pubsub);
await pubsub.close();
console.log('Pub/Sub topics and subscriptions are ready');
