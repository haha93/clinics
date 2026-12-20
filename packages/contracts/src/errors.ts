/**
 * Every expected failure is a GraphQL error whose `extensions` has this shape.
 * Clients branch on `code` and never on the message.
 */
export const ErrorCode = {
  /** No token, or the token is invalid or expired. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Signed in, but the role is not allowed to do this. */
  FORBIDDEN: 'FORBIDDEN',
  /** Signed in, but no active staff record is linked to the login. */
  STAFF_PROFILE_NOT_FOUND: 'STAFF_PROFILE_NOT_FOUND',
  /** One or more input fields are wrong. See `fieldErrors`. */
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  PATIENT_NOT_FOUND: 'PATIENT_NOT_FOUND',
  DOCTOR_NOT_FOUND: 'DOCTOR_NOT_FOUND',
  APPOINTMENT_NOT_FOUND: 'APPOINTMENT_NOT_FOUND',
  UNAVAILABILITY_NOT_FOUND: 'UNAVAILABILITY_NOT_FOUND',
  /** Another BOOKED appointment holds this doctor and start time. */
  SLOT_ALREADY_BOOKED: 'SLOT_ALREADY_BOOKED',
  /** The slot is past, beyond the window, off the schedule or inside time off. */
  SLOT_NOT_AVAILABLE: 'SLOT_NOT_AVAILABLE',
  /** See `existingAppointment`. */
  PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT: 'PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT',
  /** Only an upcoming BOOKED appointment can be cancelled or rescheduled. */
  APPOINTMENT_NOT_CHANGEABLE: 'APPOINTMENT_NOT_CHANGEABLE',
  STAFF_NOT_FOUND: 'STAFF_NOT_FOUND',
  /** Admins cannot change their own role or deactivate themselves, so one admin always remains. */
  CANNOT_CHANGE_OWN_ACCESS: 'CANNOT_CHANGE_OWN_ACCESS',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const FieldErrorCode = {
  REQUIRED: 'REQUIRED',
  INVALID: 'INVALID',
  /** The email or mobile number belongs to another patient, or the email to another staff member. */
  ALREADY_REGISTERED: 'ALREADY_REGISTERED',
  /** Two blocks on the same day overlap. */
  OVERLAP: 'OVERLAP',
} as const;
export type FieldErrorCode = (typeof FieldErrorCode)[keyof typeof FieldErrorCode];

export interface FieldError {
  /** Path inside `input`, for example "phone" or "weeklySchedule.2.start". */
  field: string;
  code: FieldErrorCode;
  /** Ready to show next to the field. */
  message: string;
  /** Set when code is ALREADY_REGISTERED on a patient. */
  existingPatient?: { id: string; patientCode: string };
}

export interface ClinicErrorExtensions {
  code: ErrorCode;
  /** Set when code is VALIDATION_FAILED. */
  fieldErrors?: FieldError[];
  /** Set when code is PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT. */
  existingAppointment?: { id: string; appointmentCode: string; startTime: string };
}
