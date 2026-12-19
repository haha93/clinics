import { Module } from '@nestjs/common';
import { EventPublisher } from './event-publisher.js';
import { OutboxRelay } from './outbox.relay.js';
import { OutboxService } from './outbox.service.js';

@Module({ providers: [OutboxService, OutboxRelay, EventPublisher], exports: [OutboxService] })
export class OutboxModule {}
