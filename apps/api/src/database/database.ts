import { Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import {
  MongoClient,
  MongoServerError,
  type ClientSession,
  type Collection,
  type Db,
} from 'mongodb';
import { ClinicConfig } from '../config.js';
import type {
  AppointmentDoc,
  CounterDoc,
  DoctorDoc,
  LockDoc,
  NotificationDoc,
  OutboxDoc,
  PatientDoc,
  StaffDoc,
  UnavailabilityDoc,
} from './documents.js';

const DUPLICATE_KEY = 11000;
const MAX_LOCK_RACES = 20;
const CODE_FORMATS = {
  patient: { prefix: 'P', digits: 6 },
  appointment: { prefix: 'A', digits: 6 },
  staff: { prefix: 'S', digits: 4 },
};
const SEVEN_DAYS_IN_SECONDS = 7 * 24 * 60 * 60;

/** Names the indexed fields when the error is a unique index violation. */
export function duplicateKeyFields(error: unknown): string[] | null {
  if (!(error instanceof MongoServerError) || error.code !== DUPLICATE_KEY) return null;
  return Object.keys((error.keyPattern as Record<string, unknown> | undefined) ?? {});
}

class LockRaceError extends Error {}

@Injectable()
export class Database implements OnModuleInit, OnApplicationShutdown {
  private readonly client: MongoClient;
  readonly db: Db;

  readonly patients: Collection<PatientDoc>;
  readonly doctors: Collection<DoctorDoc>;
  readonly unavailability: Collection<UnavailabilityDoc>;
  readonly staff: Collection<StaffDoc>;
  readonly appointments: Collection<AppointmentDoc>;
  readonly notifications: Collection<NotificationDoc>;
  readonly outbox: Collection<OutboxDoc>;
  private readonly patientDoctorLocks: Collection<LockDoc>;
  private readonly doctorDayLocks: Collection<LockDoc>;
  private readonly counters: Collection<CounterDoc>;

  constructor(config: ClinicConfig) {
    this.client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });
    this.db = this.client.db();
    this.patients = this.db.collection('patients');
    this.doctors = this.db.collection('doctors');
    this.unavailability = this.db.collection('doctor_unavailability');
    this.staff = this.db.collection('staff');
    this.appointments = this.db.collection('appointments');
    this.notifications = this.db.collection('notifications');
    this.outbox = this.db.collection('outbox');
    this.patientDoctorLocks = this.db.collection('patient_doctor_locks');
    this.doctorDayLocks = this.db.collection('doctor_day_locks');
    this.counters = this.db.collection('counters');
  }

  async onModuleInit() {
    await this.client.connect();
    await Promise.all([
      this.patients.createIndexes([
        { key: { patientCode: 1 }, unique: true },
        { key: { email: 1 }, unique: true },
        { key: { phone: 1 }, unique: true },
        { key: { lastName: 1, firstName: 1 }, collation: { locale: 'en', strength: 2 } },
      ]),
      this.doctors.createIndexes([
        { key: { doctorCode: 1 }, unique: true },
        { key: { specialization: 1 } },
        { key: { authUserId: 1 }, unique: true, partialFilterExpression: { authUserId: { $exists: true } } },
      ]),
      this.unavailability.createIndex({ doctorId: 1, date: 1 }),
      this.staff.createIndexes([
        { key: { staffCode: 1 }, unique: true },
        { key: { authUserId: 1 }, unique: true },
        { key: { email: 1 }, unique: true },
      ]),
      this.appointments.createIndexes([
        // The final guarantee against double-booking a doctor.
        { key: { doctorId: 1, startTime: 1 }, unique: true, partialFilterExpression: { status: 'BOOKED' } },
        { key: { appointmentCode: 1 }, unique: true },
        { key: { startTime: 1 } },
        { key: { patientId: 1, doctorId: 1, startTime: 1 } },
        { key: { status: 1, startTime: 1 } },
      ]),
      this.outbox.createIndexes([
        { key: { status: 1, nextAttemptAt: 1 } },
        { key: { publishedAt: 1 }, expireAfterSeconds: SEVEN_DAYS_IN_SECONDS },
      ]),
      // The worker writes notifications and creates their indexes.
    ]);
  }

  async onApplicationShutdown() {
    await this.client.close();
  }

  /**
   * Runs `work` in a transaction. The driver re-runs it after a write conflict,
   * so `work` must not have side effects outside the session.
   */
  async transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    for (let race = 1; ; race++) {
      try {
        return await this.client.withSession((session) =>
          session.withTransaction(() => work(session), {
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' },
          }),
        );
      } catch (error) {
        if (!(error instanceof LockRaceError) || race >= MAX_LOCK_RACES) throw error;
      }
    }
  }

  /** Serializes work on one patient with one doctor. */
  lockPatientDoctor(patientId: string, doctorId: string, session: ClientSession) {
    return this.lock(this.patientDoctorLocks, `${patientId}:${doctorId}`, session);
  }

  /** Serializes booking, rescheduling and time off on one doctor's day. */
  lockDoctorDay(doctorId: string, date: string, session: ClientSession) {
    return this.lock(this.doctorDayLocks, `${doctorId}:${date}`, session);
  }

  private async lock(locks: Collection<LockDoc>, key: string, session: ClientSession) {
    try {
      // $inc makes every call a real change. Writing an equal timestamp would
      // be a no-op, and a no-op does not conflict with the other transaction.
      await locks.updateOne(
        { _id: key },
        { $inc: { version: 1 }, $set: { touchedAt: new Date() } },
        { upsert: true, session },
      );
    } catch (error) {
      // Two transactions can both try to create the record. The loser starts again.
      if (duplicateKeyFields(error)) throw new LockRaceError(`Lost the race to create lock ${key}`);
      throw error;
    }
  }

  /**
   * Returns the next readable code, for example P000101. Kept out of transactions
   * so that bookings do not queue on the counter. A failed booking leaves a gap.
   */
  async nextCode(counter: keyof typeof CODE_FORMATS): Promise<string> {
    const updated = await this.counters.findOneAndUpdate(
      { _id: counter },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    const { prefix, digits } = CODE_FORMATS[counter];
    return prefix + String(updated!.seq).padStart(digits, '0');
  }
}
