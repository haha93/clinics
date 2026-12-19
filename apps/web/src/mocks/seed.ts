import type { ScheduleBlock, Weekday } from '@clinic/contracts';

/** Fictional demo data for the in-browser mock API. */

const weekdays = (days: Weekday[], blocks: [string, string][]): ScheduleBlock[] =>
  days.flatMap((day) => blocks.map(([start, end]) => ({ day, start, end })));

const MON_FRI: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];

export const seedDoctors = [
  {
    id: 'd0000000-0000-4000-8000-000000000201',
    doctorCode: 'D201',
    name: 'Dr. Meera Iyer',
    specialization: 'Cardiology',
    weeklySchedule: [
      ...weekdays(MON_FRI, [
        ['09:00', '13:00'],
        ['14:00', '17:00'],
      ]),
      ...weekdays(['SAT'], [['09:00', '13:00']]),
    ],
  },
  {
    id: 'd0000000-0000-4000-8000-000000000202',
    doctorCode: 'D202',
    name: 'Dr. Arjun Menon',
    specialization: 'General Medicine',
    weeklySchedule: weekdays(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], [
      ['10:00', '13:00'],
      ['15:00', '18:00'],
    ]),
  },
  {
    id: 'd0000000-0000-4000-8000-000000000203',
    doctorCode: 'D203',
    name: 'Dr. Kavya Reddy',
    specialization: 'Pediatrics',
    weeklySchedule: weekdays(['MON', 'WED', 'FRI'], [['09:00', '12:00']]),
  },
  {
    id: 'd0000000-0000-4000-8000-000000000204',
    doctorCode: 'D204',
    name: 'Dr. Rohan Shah',
    specialization: 'Dermatology',
    weeklySchedule: weekdays(['TUE', 'THU'], [['14:00', '17:00']]),
  },
];

export const seedPatients: [string, string, string, string, string][] = [
  ['Ananya', 'Rao', '1988-03-14', 'ananya.rao@example.com', '+919876543210'],
  ['Rahul', 'Verma', '1975-11-02', 'rahul.verma@example.com', '+919123456780'],
  ['Sneha', 'Raman', '1994-07-21', 'sneha.raman@example.com', '+919988776655'],
  ['Vikram', 'Rathore', '1969-01-09', 'v.rathore@example.com', '+919000011223'],
  ['Farah', 'Rahman', '2001-04-30', 'farah.r@example.com', '+918877665544'],
  ['Karthik', 'Rajan', '1983-09-17', 'karthik.rajan@example.com', '+919765432109'],
  ['Meghna', 'Rao', '2015-12-05', 'meghna.rao@example.com', '+919345678901'],
  ['Arun', 'Prasad', '1959-06-11', 'arun.prasad@example.com', '+447700900123'],
  ['Divya', 'Raghavan', '1990-02-28', 'divya.r@example.com', '+919444455566'],
  ['Imran', 'Rashid', '1979-08-13', 'imran.rashid@example.com', '+919555566677'],
  ['Lakshmi', 'Narayan', '1962-10-03', 'lakshmi.n@example.com', '+919666677788'],
  ['Rohit', 'Kapoor', '1986-05-19', 'rohit.kapoor@example.com', '+919777788899'],
  ['Pooja', 'Hegde', '1997-03-07', 'pooja.hegde@example.com', '+918888899900'],
  ['Suresh', 'Babu', '1955-12-25', 'suresh.babu@example.com', '+919811122233'],
  ['Neelam', 'Joshi', '1972-07-08', 'neelam.joshi@example.com', '+919822233344'],
  ["Aisha", "D'Souza", '1999-09-09', 'aisha.dsouza@example.com', '+919833344455'],
  ['Gaurav', 'Mehta', '1981-01-31', 'gaurav.mehta@example.com', '+919844455566'],
  ['Kiran', 'Kumar', '1993-06-15', 'kiran.kumar@example.com', '+919855566677'],
  ['Tanvi', 'Shetty', '2008-11-20', 'tanvi.shetty@example.com', '+919866677788'],
  ['Manoj', 'Pillai', '1966-04-04', 'manoj.pillai@example.com', '+919877788899'],
  ['Zoya', 'Khan', '1991-08-26', 'zoya.khan@example.com', '+919888899911'],
  ['Harish', 'Chandra', '1977-02-14', 'harish.c@example.com', '+919899900022'],
  ['Priyanka', 'Sen', '1985-10-10', 'priyanka.sen@example.com', '+919700011122'],
];

export const seedStaff = {
  RECEPTIONIST: {
    id: 's0000000-0000-4000-8000-000000000001',
    staffCode: 'S001',
    firstName: 'Priya',
    lastName: 'Nair',
    email: 'priya.nair@clinic.example',
    phone: '+919812345678',
    designation: 'Receptionist',
    department: 'Front desk',
    dateOfJoining: '2022-06-01',
    experienceYears: 4.5,
  },
  ADMIN: {
    id: 's0000000-0000-4000-8000-000000000002',
    staffCode: 'S002',
    firstName: 'Neha',
    lastName: 'Joshi',
    email: 'neha.joshi@clinic.example',
    phone: '+919812345679',
    designation: 'Clinic administrator',
    department: 'Administration',
    dateOfJoining: '2020-01-15',
    experienceYears: 9,
  },
} as const;
