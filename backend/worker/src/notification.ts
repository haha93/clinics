import { randomUUID } from 'node:crypto';
import { NotificationType, type AppointmentEvent } from '@clinic/contracts';
import { DateTime } from 'luxon';

/** The `notifications` collection in docs/database-design.md. */
export interface NotificationDoc {
  _id: string;
  eventId: string;
  type: NotificationType;
  appointmentId: string;
  appointmentCode: string;
  patientCode: string;
  doctorCode: string;
  message: string;
  createdAt: Date;
}

const EVENT_TYPES = ['AppointmentBooked', 'AppointmentRescheduled', 'AppointmentCancelled'];
const COMMON_FIELDS = ['appointmentId', 'appointmentCode', 'patientCode', 'doctorCode', 'startTime'];

/** Throws when the message is not an event this version understands. */
export function parseEvent(data: string): AppointmentEvent {
  const event = JSON.parse(data) as Partial<AppointmentEvent> | null;
  if (!event || typeof event.eventId !== 'string' || !event.eventId) throw new Error('The event has no eventId');
  if (!EVENT_TYPES.includes(event.eventType as string)) throw new Error(`Unknown event type ${event.eventType}`);
  if (event.eventVersion !== 1) throw new Error(`Unsupported event version ${event.eventVersion}`);

  const payload = (event.payload ?? {}) as unknown as Record<string, unknown>;
  const missing = COMMON_FIELDS.filter((field) => typeof payload[field] !== 'string');
  if (missing.length > 0) throw new Error(`The event payload is missing ${missing.join(', ')}`);
  return event as AppointmentEvent;
}

export function toNotification(event: AppointmentEvent, timeZone: string, now = new Date()): NotificationDoc {
  const { appointmentId, appointmentCode, patientCode, doctorCode } = event.payload;
  const record = { _id: randomUUID(), eventId: event.eventId, appointmentId, appointmentCode, patientCode, doctorCode };
  const subject = `Appointment ${appointmentCode} for Patient ${patientCode} with Doctor ${doctorCode}`;

  switch (event.eventType) {
    case 'AppointmentBooked':
      return {
        ...record,
        type: NotificationType.APPOINTMENT_BOOKED,
        message: `Appointment booked successfully for Patient ${patientCode} with Doctor ${doctorCode}.`,
        createdAt: now,
      };
    case 'AppointmentRescheduled': {
      const newTime = DateTime.fromISO(event.payload.startTime, { zone: timeZone, locale: 'en-US' });
      return {
        ...record,
        type: NotificationType.APPOINTMENT_RESCHEDULED,
        message: `${subject} moved to ${newTime.toFormat('ccc, d LLL h:mm a')}.`,
        createdAt: now,
      };
    }
    case 'AppointmentCancelled': {
      const reason = event.payload.cancellationReason?.replace(/\.+$/, '');
      return {
        ...record,
        type: NotificationType.APPOINTMENT_CANCELLED,
        message: `${subject} cancelled${reason ? `: ${reason}` : ''}.`,
        createdAt: now,
      };
    }
  }
}
