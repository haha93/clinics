/** Pub/Sub contract between the API's outbox relay (publisher) and the worker (consumer). */

export const PubSubNames = {
  topic: 'appointment-events',
  subscription: 'notification-worker',
  deadLetterTopic: 'appointment-events-dead-letter',
  /** Keeps dead-lettered messages so they can be inspected and replayed. */
  deadLetterSubscription: 'appointment-events-dead-letter-inspect',
} as const;

export const AppointmentEventType = {
  BOOKED: 'AppointmentBooked',
  RESCHEDULED: 'AppointmentRescheduled',
  CANCELLED: 'AppointmentCancelled',
} as const;
export type AppointmentEventType = (typeof AppointmentEventType)[keyof typeof AppointmentEventType];

/** Codes only: names and contact details stay out of events. All times are ISO 8601 UTC. */
export interface AppointmentEventPayload {
  appointmentId: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  doctorId: string;
  doctorCode: string;
  /** For a reschedule, this is the new time. */
  startTime: string;
  endTime: string;
}

interface EventEnvelope<Type extends AppointmentEventType, Payload> {
  /** UUID, equal to the outbox `_id`. The consumer uses it to ignore duplicates. */
  eventId: string;
  eventType: Type;
  /** Raised only for a breaking payload change. */
  eventVersion: 1;
  /** The appointment ID. */
  aggregateId: string;
  occurredAt: string;
  payload: Payload;
}

export type AppointmentBookedEvent = EventEnvelope<'AppointmentBooked', AppointmentEventPayload>;
export type AppointmentRescheduledEvent = EventEnvelope<
  'AppointmentRescheduled',
  AppointmentEventPayload & { previousStartTime: string }
>;
export type AppointmentCancelledEvent = EventEnvelope<
  'AppointmentCancelled',
  AppointmentEventPayload & { cancellationReason: string | null }
>;

/** The message body is this object as JSON. `eventType` and `eventVersion` are also message attributes. */
export type AppointmentEvent =
  | AppointmentBookedEvent
  | AppointmentRescheduledEvent
  | AppointmentCancelledEvent;
