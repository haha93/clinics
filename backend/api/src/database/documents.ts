import type {
  AppointmentEventPayload,
  AppointmentEventType,
  AppointmentStatus,
  NotificationType,
  Weekday,
} from '@clinic/contracts';

// Field meanings are in docs/database-design.md. Every _id is a UUID string unless noted.

export interface PatientDoc {
  _id: string;
  patientCode: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ScheduleBlockDoc {
  day: Weekday;
  start: string;
  end: string;
}

export interface DoctorDoc {
  _id: string;
  doctorCode: string;
  name: string;
  specialization: string;
  active: boolean;
  authUserId?: string;
  weeklySchedule: ScheduleBlockDoc[];
  updatedBy: string | null;
  updatedAt: Date;
}

export interface UnavailabilityDoc {
  _id: string;
  doctorId: string;
  date: string;
  /** Both times are null for the whole day. */
  startTime: string | null;
  endTime: string | null;
  reason: string;
  createdBy: string;
  createdAt: Date;
}

export interface StaffDoc {
  _id: string;
  staffCode: string;
  authUserId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  dateOfJoining: string;
  experienceYears: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AppointmentDoc {
  _id: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
  cancellationReason: string | null;
  rescheduleHistory: { fromStart: Date; toStart: Date; at: Date; by: string }[];
  createdBy: string;
  cancelledBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  cancelledAt: Date | null;
}

/** `_id` is "<patientId>:<doctorId>" or "<doctorId>:<YYYY-MM-DD>". */
export interface LockDoc {
  _id: string;
  version: number;
  touchedAt: Date;
}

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

export type OutboxStatus = 'PENDING' | 'PUBLISHED' | 'FAILED';

export interface OutboxDoc {
  _id: string;
  eventType: AppointmentEventType;
  eventVersion: 1;
  aggregateId: string;
  payload: AppointmentEventPayload;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  createdAt: Date;
  publishedAt: Date | null;
}

export interface CounterDoc {
  _id: 'patient' | 'doctor' | 'appointment' | 'staff';
  seq: number;
}
