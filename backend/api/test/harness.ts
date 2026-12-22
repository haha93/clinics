import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AppointmentEvent, ClinicErrorExtensions, Role, Weekday } from '@clinic/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { AppModule } from '../src/app.module.js';
import { Clock } from '../src/common/clock.js';
import { ClinicConfig } from '../src/config.js';
import { Database } from '../src/database/database.js';
import type { DoctorDoc, StaffDoc } from '../src/database/documents.js';
import { EventPublisher } from '../src/outbox/event-publisher.js';
import { FakeKeycloak } from './fake-keycloak.js';

const ISSUER = 'http://issuer.test/realms/clinic';
const AUDIENCE = 'clinic-api';

/** Saturday, 10:15 in the clinic. Monday 21 December is the usual test day. */
export const NOW = new Date('2026-12-19T10:15:00+05:30');
export const MONDAY = '2026-12-21';
export const at = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`).toISOString();

export interface Result {
  data: any;
  error: (ClinicErrorExtensions & { message: string }) | undefined;
}

export class FakePublisher {
  published: AppointmentEvent[] = [];
  failWith: Error | null = null;

  async publish(event: AppointmentEvent) {
    if (this.failWith) throw this.failWith;
    this.published.push(event);
  }
}

/**
 * The real app over HTTP, with its own database on the Docker MongoDB. Only the
 * clock, the Pub/Sub publisher and Keycloak are replaced.
 */
export class Harness {
  readonly clock = { current: NOW, now: () => this.clock.current };
  readonly publisher = new FakePublisher();
  readonly keycloak = new FakeKeycloak();
  app!: INestApplication;
  database!: Database;
  private url!: string;
  private jwks!: Server;
  private privateKey!: CryptoKey;
  private phone = 9000000000;
  readonly receptionist = staffMember('S0001', 'Priya', 'Nair');
  readonly admin = staffMember('S0002', 'Neha', 'Joshi');

  async start() {
    const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
    this.privateKey = privateKey;
    const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' };
    this.jwks = createServer((_, response) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve) => this.jwks.listen(0, '127.0.0.1', resolve));

    await this.keycloak.start();
    this.keycloak.add(this.receptionist.authUserId, ['RECEPTIONIST']);
    this.keycloak.add(this.admin.authUserId, ['ADMIN']);

    const config: ClinicConfig = {
      mongoUri: `mongodb://localhost:27017/clinic_test_${randomUUID().slice(0, 8)}?replicaSet=rs0`,
      timeZone: 'Asia/Kolkata',
      bookingWindowDays: 15,
      authIssuer: ISSUER,
      authAudience: AUDIENCE,
      authJwksUri: `http://127.0.0.1:${(this.jwks.address() as AddressInfo).port}/`,
      keycloakUrl: this.keycloak.url,
      keycloakRealm: 'clinic',
      staffClientId: 'staff-client',
      staffClientSecret: 'staff-secret',
      pubsubProjectId: 'test',
      outboxPollMs: 0,
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ClinicConfig)
      .useValue(config)
      .overrideProvider(Clock)
      .useValue(this.clock)
      .overrideProvider(EventPublisher)
      .useValue(this.publisher)
      .compile();
    this.app = module.createNestApplication({ logger: ['error'] });
    await this.app.listen(0, '127.0.0.1');
    this.url = `http://127.0.0.1:${(this.app.getHttpServer().address() as AddressInfo).port}/graphql`;
    this.database = this.app.get(Database);
    await this.database.staff.insertMany([this.receptionist, this.admin]);
    await this.database.db.collection<{ _id: string; seq: number }>('counters').insertOne({ _id: 'staff', seq: 2 });
  }

  async stop() {
    await this.database.db.dropDatabase();
    await this.app.close();
    await this.keycloak.stop();
    await new Promise((resolve) => this.jwks.close(resolve));
  }

  token(claims: { sub?: string; roles?: string[]; issuer?: string; audience?: string; expires?: string } = {}) {
    return new SignJWT({ realm_access: { roles: claims.roles ?? ['RECEPTIONIST'] } })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setSubject(claims.sub ?? this.receptionist.authUserId)
      .setIssuer(claims.issuer ?? ISSUER)
      .setAudience(claims.audience ?? AUDIENCE)
      .setExpirationTime(claims.expires ?? '5m')
      .sign(this.privateKey);
  }

  async request(query: string, variables: object, token?: string): Promise<Result> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await response.json()) as { data: any; errors?: { message: string; extensions: any }[] };
    const first = body.errors?.[0];
    return { data: body.data, error: first && { message: first.message, ...first.extensions } };
  }

  async as(role: Role, query: string, variables: object = {}): Promise<Result> {
    const person = role === 'ADMIN' ? this.admin : this.receptionist;
    return this.request(query, variables, await this.token({ sub: person.authUserId, roles: [role] }));
  }

  // ---- shortcuts

  async doctor(overrides: Partial<DoctorDoc> = {}): Promise<DoctorDoc> {
    const id = randomUUID();
    const weekdays: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
    const doctor: DoctorDoc = {
      _id: id,
      doctorCode: `D-${id.slice(0, 8)}`,
      name: 'Dr. Meera Iyer',
      specialization: 'Cardiology',
      active: true,
      weeklySchedule: weekdays.flatMap((day) => [
        { day, start: '09:00', end: '13:00' },
        { day, start: '14:00', end: '17:00' },
      ]),
      updatedBy: null,
      updatedAt: NOW,
      ...overrides,
    };
    await this.database.doctors.insertOne(doctor);
    return doctor;
  }

  async patient(overrides: object = {}): Promise<{ id: string; patientCode: string }> {
    const phone = String(this.phone++);
    const input = {
      firstName: 'Ananya',
      lastName: 'Rao',
      dateOfBirth: '1988-03-14',
      email: `p${phone}@example.com`,
      phone,
      ...overrides,
    };
    const { data, error } = await this.as('RECEPTIONIST', REGISTER, { input });
    if (error) throw new Error(JSON.stringify(error));
    return data.registerPatient;
  }

  book(patientId: string, doctorId: string, startTime: string) {
    return this.as('RECEPTIONIST', BOOK, { input: { patientId, doctorId, startTime } });
  }

  reschedule(appointmentId: string, newStartTime: string) {
    return this.as('RECEPTIONIST', RESCHEDULE, { input: { appointmentId, newStartTime } });
  }

  cancel(appointmentId: string, reason?: string) {
    return this.as('RECEPTIONIST', CANCEL, { input: { appointmentId, reason } });
  }

  markUnavailable(doctorId: string, input: object = {}) {
    return this.as('ADMIN', MARK_UNAVAILABLE, {
      input: { doctorId, date: MONDAY, reason: 'Medical conference', ...input },
    });
  }

  eventsFor(appointmentId: string) {
    return this.database.outbox.find({ aggregateId: appointmentId }).sort({ createdAt: 1, _id: 1 }).toArray();
  }
}

function staffMember(staffCode: string, firstName: string, lastName: string): StaffDoc {
  return {
    _id: randomUUID(),
    staffCode,
    authUserId: randomUUID(),
    firstName,
    lastName,
    email: `${staffCode}@clinic.example`,
    phone: '+919000000001',
    designation: 'Staff',
    department: 'Clinic',
    dateOfJoining: '2023-06-12',
    experienceYears: 4,
    active: true,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const APPOINTMENT = `
  id appointmentCode patientCode patientName doctorName startTime endTime status cancellationReason cancelledAt
  rescheduleHistory { fromStart toStart by { id name } }`;

export const REGISTER = `mutation ($input: RegisterPatientInput!) {
  registerPatient(input: $input) { id patientCode firstName lastName dateOfBirth email phone createdAt }
}`;
const BOOK = `mutation ($input: BookAppointmentInput!) { bookAppointment(input: $input) { ${APPOINTMENT} } }`;
const RESCHEDULE = `mutation ($input: RescheduleAppointmentInput!) {
  rescheduleAppointment(input: $input) { ${APPOINTMENT} }
}`;
const CANCEL = `mutation ($input: CancelAppointmentInput!) { cancelAppointment(input: $input) { ${APPOINTMENT} } }`;
const MARK_UNAVAILABLE = `mutation ($input: MarkDoctorUnavailableInput!) {
  markDoctorUnavailable(input: $input) {
    unavailability { id date startTime endTime reason }
    cancelledAppointments { ${APPOINTMENT} }
  }
}`;
export const AVAILABILITY = `query ($doctorId: ID!, $from: LocalDate, $to: LocalDate) {
  doctorAvailability(doctorId: $doctorId, from: $from, to: $to) { date freeCount slots { startTime status } }
}`;
