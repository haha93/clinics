// Seeds doctors, staff and the code counters. Safe to run again: existing
// records are kept as they are, so schedule edits made in the app survive.
import { Weekday } from '@clinic/contracts';
import { MongoClient } from 'mongodb';

interface ScheduleBlock {
  day: Weekday;
  start: string;
  end: string;
}

interface DoctorDoc {
  _id: string;
  doctorCode: string;
  name: string;
  specialization: string;
  active: boolean;
  weeklySchedule: ScheduleBlock[];
  updatedBy: string | null;
  updatedAt: Date;
}

interface StaffDoc {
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

const { MON, TUE, WED, THU, FRI, SAT } = Weekday;
const hours = (days: Weekday[], ...blocks: [start: string, end: string][]): ScheduleBlock[] =>
  days.flatMap((day) => blocks.map(([start, end]) => ({ day, start, end })));

const now = new Date();

const doctors: DoctorDoc[] = [
  {
    _id: '0c7be0de-3c55-4b0e-9a6e-6d3b5c0d0201',
    doctorCode: 'D201',
    name: 'Dr. Meera Iyer',
    specialization: 'Cardiology',
    weeklySchedule: [
      ...hours([MON, TUE, WED, THU, FRI], ['09:00', '13:00'], ['14:00', '17:00']),
      ...hours([SAT], ['09:00', '13:00']),
    ],
  },
  {
    _id: '0c7be0de-3c55-4b0e-9a6e-6d3b5c0d0202',
    doctorCode: 'D202',
    name: 'Dr. Arjun Menon',
    specialization: 'General Medicine',
    weeklySchedule: hours([MON, TUE, WED, THU, FRI, SAT], ['10:00', '13:30'], ['16:00', '19:00']),
  },
  {
    _id: '0c7be0de-3c55-4b0e-9a6e-6d3b5c0d0203',
    doctorCode: 'D203',
    name: 'Dr. Kavya Reddy',
    specialization: 'Pediatrics',
    weeklySchedule: hours([MON, TUE, THU, FRI], ['09:00', '12:30'], ['15:00', '18:00']),
  },
  {
    _id: '0c7be0de-3c55-4b0e-9a6e-6d3b5c0d0204',
    doctorCode: 'D204',
    name: 'Dr. Rohan Shah',
    specialization: 'Dermatology',
    weeklySchedule: hours([TUE, THU, SAT], ['11:00', '17:00']),
  },
].map((doctor) => ({ ...doctor, active: true, updatedBy: null, updatedAt: now }));

// authUserId is the user's fixed "id" in infra/keycloak/clinic-realm.json.
const staff: StaffDoc[] = [
  {
    _id: 'a4f1c9d2-7e63-4d0b-8c21-91b7e5a30001',
    staffCode: 'S0001',
    authUserId: '5b0d9d0e-5f0b-4c57-9a35-0f6f3f1c1a01',
    firstName: 'Priya',
    lastName: 'Nair',
    email: 'priya.nair@clinic.example',
    phone: '+919000000001',
    designation: 'Front Desk Executive',
    department: 'Reception',
    dateOfJoining: '2023-06-12',
    experienceYears: 4,
  },
  {
    _id: 'a4f1c9d2-7e63-4d0b-8c21-91b7e5a30002',
    staffCode: 'S0002',
    authUserId: '5b0d9d0e-5f0b-4c57-9a35-0f6f3f1c1a02',
    firstName: 'Neha',
    lastName: 'Joshi',
    email: 'neha.joshi@clinic.example',
    phone: '+919000000002',
    designation: 'Clinic Administrator',
    department: 'Administration',
    dateOfJoining: '2020-02-03',
    experienceYears: 11,
  },
].map((person) => ({ ...person, active: true, createdAt: now, updatedAt: now }));

// The last number already used, so the first patient is P000101.
const counters = [
  { _id: 'doctor', seq: 204 },
  { _id: 'staff', seq: 2 },
  { _id: 'patient', seq: 100 },
  { _id: 'appointment', seq: 0 },
];

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI is not set. Run `pnpm setup:env` first.');

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
try {
  const db = client.db();

  async function insertMissing<T extends { _id: string }>(collection: string, docs: T[]) {
    const result = await db.collection<{ _id: string }>(collection).bulkWrite(
      docs.map(({ _id, ...fields }) => ({
        updateOne: { filter: { _id }, update: { $setOnInsert: fields }, upsert: true },
      })),
    );
    console.log(`${collection}: ${result.upsertedCount} added, ${result.matchedCount} already there`);
  }

  await insertMissing('doctors', doctors);
  await insertMissing('staff', staff);
  await insertMissing('counters', counters);
} finally {
  await client.close();
}
