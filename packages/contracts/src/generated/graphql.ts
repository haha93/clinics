import type { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  /** An instant, ISO 8601 in UTC, for example 2026-12-21T04:30:00.000Z. */
  DateTime: { input: string; output: string; }
  /** A calendar date in the clinic time zone, YYYY-MM-DD. */
  LocalDate: { input: string; output: string; }
  /** A wall-clock time in the clinic time zone, HH:mm on a 24-hour clock. */
  LocalTime: { input: string; output: string; }
};

/** Patient and doctor names are copies made at booking time. */
export type Appointment = {
  __typename?: 'Appointment';
  /** For example A000042. */
  appointmentCode: Scalars['String']['output'];
  cancellationReason?: Maybe<Scalars['String']['output']>;
  cancelledAt?: Maybe<Scalars['DateTime']['output']>;
  createdAt: Scalars['DateTime']['output'];
  doctorCode: Scalars['String']['output'];
  doctorId: Scalars['ID']['output'];
  doctorName: Scalars['String']['output'];
  endTime: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  patientCode: Scalars['String']['output'];
  patientId: Scalars['ID']['output'];
  patientName: Scalars['String']['output'];
  /** Oldest first. Empty when it was never moved. */
  rescheduleHistory: Array<RescheduleEntry>;
  startTime: Scalars['DateTime']['output'];
  status: AppointmentStatus;
};

/** All conditions must match. A condition that is left out matches everything. */
export type AppointmentFilter = {
  /** First date to include. */
  dateFrom?: InputMaybe<Scalars['LocalDate']['input']>;
  /** Last date to include. */
  dateTo?: InputMaybe<Scalars['LocalDate']['input']>;
  doctorId?: InputMaybe<Scalars['ID']['input']>;
  /** Part of the patient name (case-insensitive), or a whole appointment or patient code. */
  search?: InputMaybe<Scalars['String']['input']>;
  statuses?: InputMaybe<Array<AppointmentStatus>>;
};

export type AppointmentPage = {
  __typename?: 'AppointmentPage';
  items: Array<Appointment>;
  pageInfo: PageInfo;
};

/** A past BOOKED appointment stays BOOKED. Showing it as Completed is up to the client. */
export const AppointmentStatus = {
  BOOKED: 'BOOKED',
  CANCELLED: 'CANCELLED'
} as const;

export type AppointmentStatus = typeof AppointmentStatus[keyof typeof AppointmentStatus];
export type BookAppointmentInput = {
  doctorId: Scalars['ID']['input'];
  patientId: Scalars['ID']['input'];
  /** A FREE slot's startTime. */
  startTime: Scalars['DateTime']['input'];
};

export type CancelAppointmentInput = {
  appointmentId: Scalars['ID']['input'];
  /** At most 200 characters. */
  reason?: InputMaybe<Scalars['String']['input']>;
};

export type ClinicSettings = {
  __typename?: 'ClinicSettings';
  /** The last date that can be booked: 15 days after today. */
  lastBookableDate: Scalars['LocalDate']['output'];
  slotMinutes: Scalars['Int']['output'];
  /** IANA name, for example Asia/Kolkata. */
  timeZone: Scalars['String']['output'];
  /** Today in the clinic time zone. */
  today: Scalars['LocalDate']['output'];
};

export type CreateStaffInput = {
  /** Not in the future. */
  dateOfJoining: Scalars['LocalDate']['input'];
  /** 1 to 100 characters. */
  department: Scalars['String']['input'];
  /** 1 to 100 characters. */
  designation: Scalars['String']['input'];
  /** At most 254 characters. Stored in lowercase. */
  email: Scalars['String']['input'];
  /** 0 to 70. */
  experienceYears: Scalars['Float']['input'];
  /** Same rules as for a patient. */
  firstName: Scalars['String']['input'];
  lastName: Scalars['String']['input'];
  /** A 10-digit Indian mobile number starting with 6 to 9, or a number with a + country code. */
  phone: Scalars['String']['input'];
  role: Role;
};

export type CreateStaffResult = {
  __typename?: 'CreateStaffResult';
  staff: StaffMember;
  /** Returned only here and never stored. The person must change it when they first sign in. */
  temporaryPassword: Scalars['String']['output'];
};

export type DayAvailability = {
  __typename?: 'DayAvailability';
  date: Scalars['LocalDate']['output'];
  freeCount: Scalars['Int']['output'];
  /** Every slot in the doctor's hours that day, free or not, in time order. */
  slots: Array<Slot>;
};

export type Doctor = {
  __typename?: 'Doctor';
  active: Scalars['Boolean']['output'];
  /** For example D201. */
  doctorCode: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  specialization: Scalars['String']['output'];
  /** Ordered by weekday from MON, then by start time. */
  weeklySchedule: Array<ScheduleBlock>;
};

export type DoctorUnavailability = {
  __typename?: 'DoctorUnavailability';
  createdAt: Scalars['DateTime']['output'];
  date: Scalars['LocalDate']['output'];
  doctorId: Scalars['ID']['output'];
  endTime?: Maybe<Scalars['LocalTime']['output']>;
  id: Scalars['ID']['output'];
  reason: Scalars['String']['output'];
  /** Null, together with endTime, for the whole day. */
  startTime?: Maybe<Scalars['LocalTime']['output']>;
};

export type MarkDoctorUnavailableInput = {
  /** Today or later. */
  date: Scalars['LocalDate']['input'];
  doctorId: Scalars['ID']['input'];
  endTime?: InputMaybe<Scalars['LocalTime']['input']>;
  /** 1 to 200 characters. */
  reason: Scalars['String']['input'];
  /** On :00 or :30. Leave out both times for the whole day. */
  startTime?: InputMaybe<Scalars['LocalTime']['input']>;
};

export type MarkDoctorUnavailableResult = {
  __typename?: 'MarkDoctorUnavailableResult';
  cancelledAppointments: Array<Appointment>;
  unavailability: DoctorUnavailability;
};

export type Me = {
  __typename?: 'Me';
  dateOfJoining: Scalars['LocalDate']['output'];
  department: Scalars['String']['output'];
  designation: Scalars['String']['output'];
  email: Scalars['String']['output'];
  experienceYears: Scalars['Float']['output'];
  firstName: Scalars['String']['output'];
  /** The staff ID, not the Keycloak ID. */
  id: Scalars['ID']['output'];
  lastName: Scalars['String']['output'];
  phone: Scalars['String']['output'];
  /** Read from the access token. */
  roles: Array<Role>;
  staffCode: Scalars['String']['output'];
};

export type Mutation = {
  __typename?: 'Mutation';
  /**
   * RECEPTIONIST, ADMIN.
   * Errors: PATIENT_NOT_FOUND, DOCTOR_NOT_FOUND, SLOT_NOT_AVAILABLE, SLOT_ALREADY_BOOKED,
   * PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT.
   */
  bookAppointment: Appointment;
  /**
   * RECEPTIONIST, ADMIN.
   * Errors: APPOINTMENT_NOT_FOUND, APPOINTMENT_NOT_CHANGEABLE, VALIDATION_FAILED.
   */
  cancelAppointment: Appointment;
  /**
   * Creates the Keycloak login and the staff profile. ADMIN.
   * Errors: VALIDATION_FAILED, including ALREADY_REGISTERED on `email`.
   */
  createStaff: CreateStaffResult;
  /**
   * Blocks the time and cancels the BOOKED appointments inside it, with the reason "Doctor unavailable". ADMIN.
   * Errors: DOCTOR_NOT_FOUND, VALIDATION_FAILED.
   */
  markDoctorUnavailable: MarkDoctorUnavailableResult;
  /**
   * RECEPTIONIST, ADMIN.
   * Errors: VALIDATION_FAILED, including ALREADY_REGISTERED on `email` or `phone`.
   */
  registerPatient: Patient;
  /**
   * Opens the time again and returns the removed ID. Appointments it cancelled stay cancelled. ADMIN.
   * Errors: UNAVAILABILITY_NOT_FOUND.
   */
  removeDoctorUnavailability: Scalars['ID']['output'];
  /**
   * Moves the appointment to another slot with the same doctor. RECEPTIONIST, ADMIN.
   * Errors: APPOINTMENT_NOT_FOUND, APPOINTMENT_NOT_CHANGEABLE, SLOT_NOT_AVAILABLE, SLOT_ALREADY_BOOKED,
   * PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT.
   */
  rescheduleAppointment: Appointment;
  /**
   * Deactivating blocks the person at once and disables their login. Nothing is deleted. ADMIN.
   * Errors: STAFF_NOT_FOUND, CANNOT_CHANGE_OWN_ACCESS.
   */
  setStaffActive: StaffMember;
  /**
   * Replaces the person's role in Keycloak. A signed-in person gets it when their token is next
   * refreshed, within 5 minutes. ADMIN.
   * Errors: STAFF_NOT_FOUND, CANNOT_CHANGE_OWN_ACCESS.
   */
  setStaffRole: StaffMember;
  /**
   * Replaces the whole weekly schedule. Booked appointments are not affected. ADMIN.
   * Errors: DOCTOR_NOT_FOUND, VALIDATION_FAILED.
   */
  updateDoctorSchedule: Doctor;
};


export type MutationBookAppointmentArgs = {
  input: BookAppointmentInput;
};


export type MutationCancelAppointmentArgs = {
  input: CancelAppointmentInput;
};


export type MutationCreateStaffArgs = {
  input: CreateStaffInput;
};


export type MutationMarkDoctorUnavailableArgs = {
  input: MarkDoctorUnavailableInput;
};


export type MutationRegisterPatientArgs = {
  input: RegisterPatientInput;
};


export type MutationRemoveDoctorUnavailabilityArgs = {
  id: Scalars['ID']['input'];
};


export type MutationRescheduleAppointmentArgs = {
  input: RescheduleAppointmentInput;
};


export type MutationSetStaffActiveArgs = {
  input: SetStaffActiveInput;
};


export type MutationSetStaffRoleArgs = {
  input: SetStaffRoleInput;
};


export type MutationUpdateDoctorScheduleArgs = {
  input: UpdateDoctorScheduleInput;
};

export type Notification = {
  __typename?: 'Notification';
  appointmentCode: Scalars['String']['output'];
  appointmentId: Scalars['ID']['output'];
  createdAt: Scalars['DateTime']['output'];
  doctorCode: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  message: Scalars['String']['output'];
  patientCode: Scalars['String']['output'];
  type: NotificationType;
};

export type NotificationPage = {
  __typename?: 'NotificationPage';
  items: Array<Notification>;
  pageInfo: PageInfo;
};

export const NotificationType = {
  APPOINTMENT_BOOKED: 'APPOINTMENT_BOOKED',
  APPOINTMENT_CANCELLED: 'APPOINTMENT_CANCELLED',
  APPOINTMENT_RESCHEDULED: 'APPOINTMENT_RESCHEDULED'
} as const;

export type NotificationType = typeof NotificationType[keyof typeof NotificationType];
export type PageInfo = {
  __typename?: 'PageInfo';
  /** Starts at 1. */
  page: Scalars['Int']['output'];
  /** At most 100. */
  pageSize: Scalars['Int']['output'];
  totalItems: Scalars['Int']['output'];
  totalPages: Scalars['Int']['output'];
};

export type Patient = {
  __typename?: 'Patient';
  createdAt: Scalars['DateTime']['output'];
  dateOfBirth: Scalars['LocalDate']['output'];
  email: Scalars['String']['output'];
  firstName: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  lastName: Scalars['String']['output'];
  /** For example P000101. */
  patientCode: Scalars['String']['output'];
  /** E.164, for example +919876543210. */
  phone: Scalars['String']['output'];
};

export type PatientPage = {
  __typename?: 'PatientPage';
  items: Array<Patient>;
  pageInfo: PageInfo;
};

export type Query = {
  __typename?: 'Query';
  /** Null when there is no such appointment. RECEPTIONIST, ADMIN. */
  appointment?: Maybe<Appointment>;
  /** Sorted by start time. RECEPTIONIST, ADMIN. */
  appointments: AppointmentPage;
  /** Preview: the appointments that markDoctorUnavailable would cancel for the same input. ADMIN. */
  appointmentsAffectedByUnavailability: Array<Appointment>;
  /** Time zone and booking limits, so clients do not hard-code them. RECEPTIONIST, ADMIN. */
  clinic: ClinicSettings;
  /** Null when there is no such doctor. RECEPTIONIST, ADMIN. */
  doctor?: Maybe<Doctor>;
  /**
   * One entry per date, in order, including dates without slots. RECEPTIONIST, ADMIN.
   * Without `from` and `to` it covers the whole booking window. Dates outside the window are left out.
   */
  doctorAvailability: Array<DayAvailability>;
  /** Time off from today onwards, soonest first. ADMIN. */
  doctorUnavailability: Array<DoctorUnavailability>;
  /** Active doctors, sorted by name. RECEPTIONIST, ADMIN. */
  doctors: Array<Doctor>;
  /** The signed-in person. RECEPTIONIST, ADMIN. */
  me: Me;
  /** Newest first. ADMIN. */
  notifications: NotificationPage;
  /** Null when there is no such patient. RECEPTIONIST, ADMIN. */
  patient?: Maybe<Patient>;
  /**
   * Sorted by last name, then first name. RECEPTIONIST, ADMIN.
   * `search` is a case-insensitive match on first or last name, or a whole patient code.
   */
  patients: PatientPage;
  /**
   * Sorted by last name, then first name, including deactivated people. ADMIN.
   * `search` is a case-insensitive match on first or last name, or a whole staff code or email.
   */
  staff: StaffPage;
};


export type QueryAppointmentArgs = {
  id: Scalars['ID']['input'];
};


export type QueryAppointmentsArgs = {
  filter?: InputMaybe<AppointmentFilter>;
  page?: InputMaybe<Scalars['Int']['input']>;
  pageSize?: InputMaybe<Scalars['Int']['input']>;
  sort?: InputMaybe<SortDirection>;
};


export type QueryAppointmentsAffectedByUnavailabilityArgs = {
  input: MarkDoctorUnavailableInput;
};


export type QueryDoctorArgs = {
  id: Scalars['ID']['input'];
};


export type QueryDoctorAvailabilityArgs = {
  doctorId: Scalars['ID']['input'];
  from?: InputMaybe<Scalars['LocalDate']['input']>;
  to?: InputMaybe<Scalars['LocalDate']['input']>;
};


export type QueryDoctorUnavailabilityArgs = {
  doctorId: Scalars['ID']['input'];
};


export type QueryNotificationsArgs = {
  page?: InputMaybe<Scalars['Int']['input']>;
  pageSize?: InputMaybe<Scalars['Int']['input']>;
  type?: InputMaybe<NotificationType>;
};


export type QueryPatientArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPatientsArgs = {
  page?: InputMaybe<Scalars['Int']['input']>;
  pageSize?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryStaffArgs = {
  page?: InputMaybe<Scalars['Int']['input']>;
  pageSize?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};

export type RegisterPatientInput = {
  /** Not in the future and at most 120 years ago. */
  dateOfBirth: Scalars['LocalDate']['input'];
  /** At most 254 characters. Stored in lowercase. */
  email: Scalars['String']['input'];
  /** 1 to 50 letters, spaces, hyphens or apostrophes. */
  firstName: Scalars['String']['input'];
  /** Same rules as firstName. */
  lastName: Scalars['String']['input'];
  /** A 10-digit Indian mobile number starting with 6 to 9, or a number with a + country code. */
  phone: Scalars['String']['input'];
};

export type RescheduleAppointmentInput = {
  appointmentId: Scalars['ID']['input'];
  /** A FREE slot's startTime. */
  newStartTime: Scalars['DateTime']['input'];
};

export type RescheduleEntry = {
  __typename?: 'RescheduleEntry';
  at: Scalars['DateTime']['output'];
  by: StaffRef;
  fromStart: Scalars['DateTime']['output'];
  toStart: Scalars['DateTime']['output'];
};

export const Role = {
  ADMIN: 'ADMIN',
  RECEPTIONIST: 'RECEPTIONIST'
} as const;

export type Role = typeof Role[keyof typeof Role];
export type ScheduleBlock = {
  __typename?: 'ScheduleBlock';
  day: Weekday;
  end: Scalars['LocalTime']['output'];
  start: Scalars['LocalTime']['output'];
};

/** Times fall on :00 or :30, `end` is after `start`, and blocks on the same day do not overlap. */
export type ScheduleBlockInput = {
  day: Weekday;
  end: Scalars['LocalTime']['input'];
  start: Scalars['LocalTime']['input'];
};

export type SetStaffActiveInput = {
  active: Scalars['Boolean']['input'];
  staffId: Scalars['ID']['input'];
};

export type SetStaffRoleInput = {
  role: Role;
  staffId: Scalars['ID']['input'];
};

export type Slot = {
  __typename?: 'Slot';
  endTime: Scalars['DateTime']['output'];
  /** Send this back as `startTime` when booking or rescheduling. */
  startTime: Scalars['DateTime']['output'];
  status: SlotStatus;
};

export const SlotStatus = {
  BOOKED: 'BOOKED',
  FREE: 'FREE',
  PAST: 'PAST',
  /** Covered by the doctor's time off. */
  UNAVAILABLE: 'UNAVAILABLE'
} as const;

export type SlotStatus = typeof SlotStatus[keyof typeof SlotStatus];
export const SortDirection = {
  ASC: 'ASC',
  DESC: 'DESC'
} as const;

export type SortDirection = typeof SortDirection[keyof typeof SortDirection];
export type StaffMember = {
  __typename?: 'StaffMember';
  active: Scalars['Boolean']['output'];
  dateOfJoining: Scalars['LocalDate']['output'];
  department: Scalars['String']['output'];
  designation: Scalars['String']['output'];
  /** Also what the person signs in with. */
  email: Scalars['String']['output'];
  experienceYears: Scalars['Float']['output'];
  firstName: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  lastName: Scalars['String']['output'];
  phone: Scalars['String']['output'];
  /** Read from Keycloak. Null when the login is gone or has no clinic role. */
  role?: Maybe<Role>;
  /** For example S0003. */
  staffCode: Scalars['String']['output'];
};

export type StaffPage = {
  __typename?: 'StaffPage';
  items: Array<StaffMember>;
  pageInfo: PageInfo;
};

export type StaffRef = {
  __typename?: 'StaffRef';
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
};

export type UpdateDoctorScheduleInput = {
  doctorId: Scalars['ID']['input'];
  weeklySchedule: Array<ScheduleBlockInput>;
};

export const Weekday = {
  FRI: 'FRI',
  MON: 'MON',
  SAT: 'SAT',
  SUN: 'SUN',
  THU: 'THU',
  TUE: 'TUE',
  WED: 'WED'
} as const;

export type Weekday = typeof Weekday[keyof typeof Weekday];


export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = Record<PropertyKey, never>, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;





/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = {
  Appointment: ResolverTypeWrapper<Appointment>;
  AppointmentFilter: AppointmentFilter;
  AppointmentPage: ResolverTypeWrapper<AppointmentPage>;
  AppointmentStatus: AppointmentStatus;
  BookAppointmentInput: BookAppointmentInput;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  CancelAppointmentInput: CancelAppointmentInput;
  ClinicSettings: ResolverTypeWrapper<ClinicSettings>;
  CreateStaffInput: CreateStaffInput;
  CreateStaffResult: ResolverTypeWrapper<CreateStaffResult>;
  DateTime: ResolverTypeWrapper<Scalars['DateTime']['output']>;
  DayAvailability: ResolverTypeWrapper<DayAvailability>;
  Doctor: ResolverTypeWrapper<Doctor>;
  DoctorUnavailability: ResolverTypeWrapper<DoctorUnavailability>;
  Float: ResolverTypeWrapper<Scalars['Float']['output']>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  LocalDate: ResolverTypeWrapper<Scalars['LocalDate']['output']>;
  LocalTime: ResolverTypeWrapper<Scalars['LocalTime']['output']>;
  MarkDoctorUnavailableInput: MarkDoctorUnavailableInput;
  MarkDoctorUnavailableResult: ResolverTypeWrapper<MarkDoctorUnavailableResult>;
  Me: ResolverTypeWrapper<Me>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  Notification: ResolverTypeWrapper<Notification>;
  NotificationPage: ResolverTypeWrapper<NotificationPage>;
  NotificationType: NotificationType;
  PageInfo: ResolverTypeWrapper<PageInfo>;
  Patient: ResolverTypeWrapper<Patient>;
  PatientPage: ResolverTypeWrapper<PatientPage>;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  RegisterPatientInput: RegisterPatientInput;
  RescheduleAppointmentInput: RescheduleAppointmentInput;
  RescheduleEntry: ResolverTypeWrapper<RescheduleEntry>;
  Role: Role;
  ScheduleBlock: ResolverTypeWrapper<ScheduleBlock>;
  ScheduleBlockInput: ScheduleBlockInput;
  SetStaffActiveInput: SetStaffActiveInput;
  SetStaffRoleInput: SetStaffRoleInput;
  Slot: ResolverTypeWrapper<Slot>;
  SlotStatus: SlotStatus;
  SortDirection: SortDirection;
  StaffMember: ResolverTypeWrapper<StaffMember>;
  StaffPage: ResolverTypeWrapper<StaffPage>;
  StaffRef: ResolverTypeWrapper<StaffRef>;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  UpdateDoctorScheduleInput: UpdateDoctorScheduleInput;
  Weekday: Weekday;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  Appointment: Appointment;
  AppointmentFilter: AppointmentFilter;
  AppointmentPage: AppointmentPage;
  BookAppointmentInput: BookAppointmentInput;
  Boolean: Scalars['Boolean']['output'];
  CancelAppointmentInput: CancelAppointmentInput;
  ClinicSettings: ClinicSettings;
  CreateStaffInput: CreateStaffInput;
  CreateStaffResult: CreateStaffResult;
  DateTime: Scalars['DateTime']['output'];
  DayAvailability: DayAvailability;
  Doctor: Doctor;
  DoctorUnavailability: DoctorUnavailability;
  Float: Scalars['Float']['output'];
  ID: Scalars['ID']['output'];
  Int: Scalars['Int']['output'];
  LocalDate: Scalars['LocalDate']['output'];
  LocalTime: Scalars['LocalTime']['output'];
  MarkDoctorUnavailableInput: MarkDoctorUnavailableInput;
  MarkDoctorUnavailableResult: MarkDoctorUnavailableResult;
  Me: Me;
  Mutation: Record<PropertyKey, never>;
  Notification: Notification;
  NotificationPage: NotificationPage;
  PageInfo: PageInfo;
  Patient: Patient;
  PatientPage: PatientPage;
  Query: Record<PropertyKey, never>;
  RegisterPatientInput: RegisterPatientInput;
  RescheduleAppointmentInput: RescheduleAppointmentInput;
  RescheduleEntry: RescheduleEntry;
  ScheduleBlock: ScheduleBlock;
  ScheduleBlockInput: ScheduleBlockInput;
  SetStaffActiveInput: SetStaffActiveInput;
  SetStaffRoleInput: SetStaffRoleInput;
  Slot: Slot;
  StaffMember: StaffMember;
  StaffPage: StaffPage;
  StaffRef: StaffRef;
  String: Scalars['String']['output'];
  UpdateDoctorScheduleInput: UpdateDoctorScheduleInput;
};

export type AppointmentResolvers<ContextType = any, ParentType extends ResolversParentTypes['Appointment'] = ResolversParentTypes['Appointment']> = {
  appointmentCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  cancellationReason?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  cancelledAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  doctorCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  doctorId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  doctorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  endTime?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  patientCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  patientId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  patientName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  rescheduleHistory?: Resolver<Array<ResolversTypes['RescheduleEntry']>, ParentType, ContextType>;
  startTime?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['AppointmentStatus'], ParentType, ContextType>;
};

export type AppointmentPageResolvers<ContextType = any, ParentType extends ResolversParentTypes['AppointmentPage'] = ResolversParentTypes['AppointmentPage']> = {
  items?: Resolver<Array<ResolversTypes['Appointment']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
};

export type ClinicSettingsResolvers<ContextType = any, ParentType extends ResolversParentTypes['ClinicSettings'] = ResolversParentTypes['ClinicSettings']> = {
  lastBookableDate?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
  slotMinutes?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  timeZone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  today?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
};

export type CreateStaffResultResolvers<ContextType = any, ParentType extends ResolversParentTypes['CreateStaffResult'] = ResolversParentTypes['CreateStaffResult']> = {
  staff?: Resolver<ResolversTypes['StaffMember'], ParentType, ContextType>;
  temporaryPassword?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export interface DateTimeScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['DateTime'], any> {
  name: 'DateTime';
}

export type DayAvailabilityResolvers<ContextType = any, ParentType extends ResolversParentTypes['DayAvailability'] = ResolversParentTypes['DayAvailability']> = {
  date?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
  freeCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  slots?: Resolver<Array<ResolversTypes['Slot']>, ParentType, ContextType>;
};

export type DoctorResolvers<ContextType = any, ParentType extends ResolversParentTypes['Doctor'] = ResolversParentTypes['Doctor']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  doctorCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  specialization?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  weeklySchedule?: Resolver<Array<ResolversTypes['ScheduleBlock']>, ParentType, ContextType>;
};

export type DoctorUnavailabilityResolvers<ContextType = any, ParentType extends ResolversParentTypes['DoctorUnavailability'] = ResolversParentTypes['DoctorUnavailability']> = {
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  date?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
  doctorId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  endTime?: Resolver<Maybe<ResolversTypes['LocalTime']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  startTime?: Resolver<Maybe<ResolversTypes['LocalTime']>, ParentType, ContextType>;
};

export interface LocalDateScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['LocalDate'], any> {
  name: 'LocalDate';
}

export interface LocalTimeScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['LocalTime'], any> {
  name: 'LocalTime';
}

export type MarkDoctorUnavailableResultResolvers<ContextType = any, ParentType extends ResolversParentTypes['MarkDoctorUnavailableResult'] = ResolversParentTypes['MarkDoctorUnavailableResult']> = {
  cancelledAppointments?: Resolver<Array<ResolversTypes['Appointment']>, ParentType, ContextType>;
  unavailability?: Resolver<ResolversTypes['DoctorUnavailability'], ParentType, ContextType>;
};

export type MeResolvers<ContextType = any, ParentType extends ResolversParentTypes['Me'] = ResolversParentTypes['Me']> = {
  dateOfJoining?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
  department?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  designation?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  email?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  experienceYears?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  firstName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lastName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  phone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  roles?: Resolver<Array<ResolversTypes['Role']>, ParentType, ContextType>;
  staffCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type MutationResolvers<ContextType = any, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = {
  bookAppointment?: Resolver<ResolversTypes['Appointment'], ParentType, ContextType, RequireFields<MutationBookAppointmentArgs, 'input'>>;
  cancelAppointment?: Resolver<ResolversTypes['Appointment'], ParentType, ContextType, RequireFields<MutationCancelAppointmentArgs, 'input'>>;
  createStaff?: Resolver<ResolversTypes['CreateStaffResult'], ParentType, ContextType, RequireFields<MutationCreateStaffArgs, 'input'>>;
  markDoctorUnavailable?: Resolver<ResolversTypes['MarkDoctorUnavailableResult'], ParentType, ContextType, RequireFields<MutationMarkDoctorUnavailableArgs, 'input'>>;
  registerPatient?: Resolver<ResolversTypes['Patient'], ParentType, ContextType, RequireFields<MutationRegisterPatientArgs, 'input'>>;
  removeDoctorUnavailability?: Resolver<ResolversTypes['ID'], ParentType, ContextType, RequireFields<MutationRemoveDoctorUnavailabilityArgs, 'id'>>;
  rescheduleAppointment?: Resolver<ResolversTypes['Appointment'], ParentType, ContextType, RequireFields<MutationRescheduleAppointmentArgs, 'input'>>;
  setStaffActive?: Resolver<ResolversTypes['StaffMember'], ParentType, ContextType, RequireFields<MutationSetStaffActiveArgs, 'input'>>;
  setStaffRole?: Resolver<ResolversTypes['StaffMember'], ParentType, ContextType, RequireFields<MutationSetStaffRoleArgs, 'input'>>;
  updateDoctorSchedule?: Resolver<ResolversTypes['Doctor'], ParentType, ContextType, RequireFields<MutationUpdateDoctorScheduleArgs, 'input'>>;
};

export type NotificationResolvers<ContextType = any, ParentType extends ResolversParentTypes['Notification'] = ResolversParentTypes['Notification']> = {
  appointmentCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  appointmentId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  doctorCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  patientCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['NotificationType'], ParentType, ContextType>;
};

export type NotificationPageResolvers<ContextType = any, ParentType extends ResolversParentTypes['NotificationPage'] = ResolversParentTypes['NotificationPage']> = {
  items?: Resolver<Array<ResolversTypes['Notification']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
};

export type PageInfoResolvers<ContextType = any, ParentType extends ResolversParentTypes['PageInfo'] = ResolversParentTypes['PageInfo']> = {
  page?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  pageSize?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  totalItems?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  totalPages?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type PatientResolvers<ContextType = any, ParentType extends ResolversParentTypes['Patient'] = ResolversParentTypes['Patient']> = {
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  dateOfBirth?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
  email?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  firstName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lastName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  patientCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  phone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type PatientPageResolvers<ContextType = any, ParentType extends ResolversParentTypes['PatientPage'] = ResolversParentTypes['PatientPage']> = {
  items?: Resolver<Array<ResolversTypes['Patient']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
};

export type QueryResolvers<ContextType = any, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = {
  appointment?: Resolver<Maybe<ResolversTypes['Appointment']>, ParentType, ContextType, RequireFields<QueryAppointmentArgs, 'id'>>;
  appointments?: Resolver<ResolversTypes['AppointmentPage'], ParentType, ContextType, RequireFields<QueryAppointmentsArgs, 'page' | 'pageSize' | 'sort'>>;
  appointmentsAffectedByUnavailability?: Resolver<Array<ResolversTypes['Appointment']>, ParentType, ContextType, RequireFields<QueryAppointmentsAffectedByUnavailabilityArgs, 'input'>>;
  clinic?: Resolver<ResolversTypes['ClinicSettings'], ParentType, ContextType>;
  doctor?: Resolver<Maybe<ResolversTypes['Doctor']>, ParentType, ContextType, RequireFields<QueryDoctorArgs, 'id'>>;
  doctorAvailability?: Resolver<Array<ResolversTypes['DayAvailability']>, ParentType, ContextType, RequireFields<QueryDoctorAvailabilityArgs, 'doctorId'>>;
  doctorUnavailability?: Resolver<Array<ResolversTypes['DoctorUnavailability']>, ParentType, ContextType, RequireFields<QueryDoctorUnavailabilityArgs, 'doctorId'>>;
  doctors?: Resolver<Array<ResolversTypes['Doctor']>, ParentType, ContextType>;
  me?: Resolver<ResolversTypes['Me'], ParentType, ContextType>;
  notifications?: Resolver<ResolversTypes['NotificationPage'], ParentType, ContextType, RequireFields<QueryNotificationsArgs, 'page' | 'pageSize'>>;
  patient?: Resolver<Maybe<ResolversTypes['Patient']>, ParentType, ContextType, RequireFields<QueryPatientArgs, 'id'>>;
  patients?: Resolver<ResolversTypes['PatientPage'], ParentType, ContextType, RequireFields<QueryPatientsArgs, 'page' | 'pageSize'>>;
  staff?: Resolver<ResolversTypes['StaffPage'], ParentType, ContextType, RequireFields<QueryStaffArgs, 'page' | 'pageSize'>>;
};

export type RescheduleEntryResolvers<ContextType = any, ParentType extends ResolversParentTypes['RescheduleEntry'] = ResolversParentTypes['RescheduleEntry']> = {
  at?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  by?: Resolver<ResolversTypes['StaffRef'], ParentType, ContextType>;
  fromStart?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  toStart?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type ScheduleBlockResolvers<ContextType = any, ParentType extends ResolversParentTypes['ScheduleBlock'] = ResolversParentTypes['ScheduleBlock']> = {
  day?: Resolver<ResolversTypes['Weekday'], ParentType, ContextType>;
  end?: Resolver<ResolversTypes['LocalTime'], ParentType, ContextType>;
  start?: Resolver<ResolversTypes['LocalTime'], ParentType, ContextType>;
};

export type SlotResolvers<ContextType = any, ParentType extends ResolversParentTypes['Slot'] = ResolversParentTypes['Slot']> = {
  endTime?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  startTime?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['SlotStatus'], ParentType, ContextType>;
};

export type StaffMemberResolvers<ContextType = any, ParentType extends ResolversParentTypes['StaffMember'] = ResolversParentTypes['StaffMember']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  dateOfJoining?: Resolver<ResolversTypes['LocalDate'], ParentType, ContextType>;
  department?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  designation?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  email?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  experienceYears?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  firstName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lastName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  phone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  role?: Resolver<Maybe<ResolversTypes['Role']>, ParentType, ContextType>;
  staffCode?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type StaffPageResolvers<ContextType = any, ParentType extends ResolversParentTypes['StaffPage'] = ResolversParentTypes['StaffPage']> = {
  items?: Resolver<Array<ResolversTypes['StaffMember']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
};

export type StaffRefResolvers<ContextType = any, ParentType extends ResolversParentTypes['StaffRef'] = ResolversParentTypes['StaffRef']> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type Resolvers<ContextType = any> = {
  Appointment?: AppointmentResolvers<ContextType>;
  AppointmentPage?: AppointmentPageResolvers<ContextType>;
  ClinicSettings?: ClinicSettingsResolvers<ContextType>;
  CreateStaffResult?: CreateStaffResultResolvers<ContextType>;
  DateTime?: GraphQLScalarType;
  DayAvailability?: DayAvailabilityResolvers<ContextType>;
  Doctor?: DoctorResolvers<ContextType>;
  DoctorUnavailability?: DoctorUnavailabilityResolvers<ContextType>;
  LocalDate?: GraphQLScalarType;
  LocalTime?: GraphQLScalarType;
  MarkDoctorUnavailableResult?: MarkDoctorUnavailableResultResolvers<ContextType>;
  Me?: MeResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  Notification?: NotificationResolvers<ContextType>;
  NotificationPage?: NotificationPageResolvers<ContextType>;
  PageInfo?: PageInfoResolvers<ContextType>;
  Patient?: PatientResolvers<ContextType>;
  PatientPage?: PatientPageResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  RescheduleEntry?: RescheduleEntryResolvers<ContextType>;
  ScheduleBlock?: ScheduleBlockResolvers<ContextType>;
  Slot?: SlotResolvers<ContextType>;
  StaffMember?: StaffMemberResolvers<ContextType>;
  StaffPage?: StaffPageResolvers<ContextType>;
  StaffRef?: StaffRefResolvers<ContextType>;
};

