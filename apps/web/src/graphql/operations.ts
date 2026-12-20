import { gql, type TypedDocumentNode } from '@apollo/client';
import type {
  Appointment,
  AppointmentFilter,
  AppointmentPage,
  BookAppointmentInput,
  CancelAppointmentInput,
  ClinicSettings,
  CreateStaffInput,
  CreateStaffResult,
  DayAvailability,
  Doctor,
  DoctorUnavailability,
  MarkDoctorUnavailableInput,
  MarkDoctorUnavailableResult,
  Me,
  NotificationPage,
  NotificationType,
  Patient,
  PatientPage,
  RegisterPatientInput,
  RescheduleAppointmentInput,
  SetStaffActiveInput,
  SetStaffRoleInput,
  SortDirection,
  StaffMember,
  StaffPage,
  UpdateDoctorScheduleInput,
} from '@clinic/contracts';

/** Operations used by the web app. Types come from the contract in packages/contracts. */

export const SESSION_QUERY: TypedDocumentNode<{ me: Me; clinic: ClinicSettings }> = gql`
  query Session {
    me {
      id
      staffCode
      firstName
      lastName
      email
      phone
      designation
      department
      dateOfJoining
      experienceYears
      roles
    }
    clinic {
      timeZone
      slotMinutes
      today
      lastBookableDate
    }
  }
`;

const PATIENT_FIELDS = gql`
  fragment PatientFields on Patient {
    id
    patientCode
    firstName
    lastName
    dateOfBirth
    email
    phone
    createdAt
  }
`;

export const PATIENTS_QUERY: TypedDocumentNode<
  { patients: PatientPage },
  { search?: string | null; page?: number; pageSize?: number }
> = gql`
  ${PATIENT_FIELDS}
  query Patients($search: String, $page: Int, $pageSize: Int) {
    patients(search: $search, page: $page, pageSize: $pageSize) {
      items {
        ...PatientFields
      }
      pageInfo {
        page
        pageSize
        totalItems
        totalPages
      }
    }
  }
`;

export const PATIENT_QUERY: TypedDocumentNode<{ patient: Patient | null }, { id: string }> = gql`
  ${PATIENT_FIELDS}
  query Patient($id: ID!) {
    patient(id: $id) {
      ...PatientFields
    }
  }
`;

export const REGISTER_PATIENT: TypedDocumentNode<{ registerPatient: Patient }, { input: RegisterPatientInput }> = gql`
  ${PATIENT_FIELDS}
  mutation RegisterPatient($input: RegisterPatientInput!) {
    registerPatient(input: $input) {
      ...PatientFields
    }
  }
`;

const DOCTOR_FIELDS = gql`
  fragment DoctorFields on Doctor {
    id
    doctorCode
    name
    specialization
    active
    weeklySchedule {
      day
      start
      end
    }
  }
`;

export const DOCTORS_QUERY: TypedDocumentNode<{ doctors: Doctor[] }> = gql`
  ${DOCTOR_FIELDS}
  query Doctors {
    doctors {
      ...DoctorFields
    }
  }
`;

export const AVAILABILITY_QUERY: TypedDocumentNode<
  { doctorAvailability: DayAvailability[] },
  { doctorId: string; from?: string | null; to?: string | null }
> = gql`
  query DoctorAvailability($doctorId: ID!, $from: LocalDate, $to: LocalDate) {
    doctorAvailability(doctorId: $doctorId, from: $from, to: $to) {
      date
      freeCount
      slots {
        startTime
        endTime
        status
      }
    }
  }
`;

const APPOINTMENT_FIELDS = gql`
  fragment AppointmentFields on Appointment {
    id
    appointmentCode
    patientId
    patientCode
    patientName
    doctorId
    doctorCode
    doctorName
    startTime
    endTime
    status
    cancellationReason
    cancelledAt
    rescheduleHistory {
      fromStart
      toStart
      at
      by {
        id
        name
      }
    }
    createdAt
  }
`;

export const APPOINTMENTS_QUERY: TypedDocumentNode<
  { appointments: AppointmentPage },
  { filter?: AppointmentFilter | null; sort?: SortDirection; page?: number; pageSize?: number }
> = gql`
  ${APPOINTMENT_FIELDS}
  query Appointments($filter: AppointmentFilter, $sort: SortDirection, $page: Int, $pageSize: Int) {
    appointments(filter: $filter, sort: $sort, page: $page, pageSize: $pageSize) {
      items {
        ...AppointmentFields
      }
      pageInfo {
        page
        pageSize
        totalItems
        totalPages
      }
    }
  }
`;

export const BOOK_APPOINTMENT: TypedDocumentNode<{ bookAppointment: Appointment }, { input: BookAppointmentInput }> = gql`
  ${APPOINTMENT_FIELDS}
  mutation BookAppointment($input: BookAppointmentInput!) {
    bookAppointment(input: $input) {
      ...AppointmentFields
    }
  }
`;

export const RESCHEDULE_APPOINTMENT: TypedDocumentNode<
  { rescheduleAppointment: Appointment },
  { input: RescheduleAppointmentInput }
> = gql`
  ${APPOINTMENT_FIELDS}
  mutation RescheduleAppointment($input: RescheduleAppointmentInput!) {
    rescheduleAppointment(input: $input) {
      ...AppointmentFields
    }
  }
`;

export const CANCEL_APPOINTMENT: TypedDocumentNode<{ cancelAppointment: Appointment }, { input: CancelAppointmentInput }> =
  gql`
    ${APPOINTMENT_FIELDS}
    mutation CancelAppointment($input: CancelAppointmentInput!) {
      cancelAppointment(input: $input) {
        ...AppointmentFields
      }
    }
  `;

export const UPDATE_DOCTOR_SCHEDULE: TypedDocumentNode<
  { updateDoctorSchedule: Doctor },
  { input: UpdateDoctorScheduleInput }
> = gql`
  ${DOCTOR_FIELDS}
  mutation UpdateDoctorSchedule($input: UpdateDoctorScheduleInput!) {
    updateDoctorSchedule(input: $input) {
      ...DoctorFields
    }
  }
`;

const UNAVAILABILITY_FIELDS = gql`
  fragment UnavailabilityFields on DoctorUnavailability {
    id
    doctorId
    date
    startTime
    endTime
    reason
    createdAt
  }
`;

export const DOCTOR_UNAVAILABILITY_QUERY: TypedDocumentNode<
  { doctorUnavailability: DoctorUnavailability[] },
  { doctorId: string }
> = gql`
  ${UNAVAILABILITY_FIELDS}
  query DoctorUnavailability($doctorId: ID!) {
    doctorUnavailability(doctorId: $doctorId) {
      ...UnavailabilityFields
    }
  }
`;

export const AFFECTED_BY_UNAVAILABILITY_QUERY: TypedDocumentNode<
  { appointmentsAffectedByUnavailability: Appointment[] },
  { input: MarkDoctorUnavailableInput }
> = gql`
  ${APPOINTMENT_FIELDS}
  query AppointmentsAffectedByUnavailability($input: MarkDoctorUnavailableInput!) {
    appointmentsAffectedByUnavailability(input: $input) {
      ...AppointmentFields
    }
  }
`;

export const MARK_DOCTOR_UNAVAILABLE: TypedDocumentNode<
  { markDoctorUnavailable: MarkDoctorUnavailableResult },
  { input: MarkDoctorUnavailableInput }
> = gql`
  ${UNAVAILABILITY_FIELDS}
  ${APPOINTMENT_FIELDS}
  mutation MarkDoctorUnavailable($input: MarkDoctorUnavailableInput!) {
    markDoctorUnavailable(input: $input) {
      unavailability {
        ...UnavailabilityFields
      }
      cancelledAppointments {
        ...AppointmentFields
      }
    }
  }
`;

export const REMOVE_DOCTOR_UNAVAILABILITY: TypedDocumentNode<{ removeDoctorUnavailability: string }, { id: string }> = gql`
  mutation RemoveDoctorUnavailability($id: ID!) {
    removeDoctorUnavailability(id: $id)
  }
`;

export const NOTIFICATIONS_QUERY: TypedDocumentNode<
  { notifications: NotificationPage },
  { type?: NotificationType | null; page?: number; pageSize?: number }
> = gql`
  query Notifications($type: NotificationType, $page: Int, $pageSize: Int) {
    notifications(type: $type, page: $page, pageSize: $pageSize) {
      items {
        id
        type
        appointmentId
        appointmentCode
        patientCode
        doctorCode
        message
        createdAt
      }
      pageInfo {
        page
        pageSize
        totalItems
        totalPages
      }
    }
  }
`;

export const APPOINTMENT_QUERY: TypedDocumentNode<{ appointment: Appointment | null }, { id: string }> = gql`
  ${APPOINTMENT_FIELDS}
  query Appointment($id: ID!) {
    appointment(id: $id) {
      ...AppointmentFields
    }
  }
`;

const STAFF_FIELDS = gql`
  fragment StaffFields on StaffMember {
    id
    staffCode
    firstName
    lastName
    email
    phone
    designation
    department
    dateOfJoining
    experienceYears
    active
    role
  }
`;

export const STAFF_QUERY: TypedDocumentNode<
  { staff: StaffPage },
  { search?: string | null; page?: number; pageSize?: number }
> = gql`
  ${STAFF_FIELDS}
  query Staff($search: String, $page: Int, $pageSize: Int) {
    staff(search: $search, page: $page, pageSize: $pageSize) {
      items {
        ...StaffFields
      }
      pageInfo {
        page
        pageSize
        totalItems
        totalPages
      }
    }
  }
`;

export const CREATE_STAFF: TypedDocumentNode<{ createStaff: CreateStaffResult }, { input: CreateStaffInput }> = gql`
  ${STAFF_FIELDS}
  mutation CreateStaff($input: CreateStaffInput!) {
    createStaff(input: $input) {
      staff {
        ...StaffFields
      }
      temporaryPassword
    }
  }
`;

export const SET_STAFF_ROLE: TypedDocumentNode<{ setStaffRole: StaffMember }, { input: SetStaffRoleInput }> = gql`
  ${STAFF_FIELDS}
  mutation SetStaffRole($input: SetStaffRoleInput!) {
    setStaffRole(input: $input) {
      ...StaffFields
    }
  }
`;

export const SET_STAFF_ACTIVE: TypedDocumentNode<{ setStaffActive: StaffMember }, { input: SetStaffActiveInput }> = gql`
  ${STAFF_FIELDS}
  mutation SetStaffActive($input: SetStaffActiveInput!) {
    setStaffActive(input: $input) {
      ...StaffFields
    }
  }
`;
