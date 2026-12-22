import {
  ErrorCode,
  FieldErrorCode,
  type ClinicErrorExtensions,
  type FieldError,
} from '@clinic/contracts';
import { GraphQLError } from 'graphql';

/** An expected failure. The client sees the message and the extensions. */
export class ClinicError extends GraphQLError {
  constructor(code: ErrorCode, message: string, details: Omit<ClinicErrorExtensions, 'code'> = {}) {
    super(message, { extensions: { code, ...details } });
  }
}

export const notFound = {
  patient: () => new ClinicError(ErrorCode.PATIENT_NOT_FOUND, 'This patient does not exist.'),
  doctor: () => new ClinicError(ErrorCode.DOCTOR_NOT_FOUND, 'This doctor does not exist.'),
  appointment: () => new ClinicError(ErrorCode.APPOINTMENT_NOT_FOUND, 'This appointment does not exist.'),
  staff: () => new ClinicError(ErrorCode.STAFF_NOT_FOUND, 'This staff member does not exist.'),
  unavailability: () => new ClinicError(ErrorCode.UNAVAILABILITY_NOT_FOUND, 'This time off does not exist.'),
};

/** Collects every field problem, so the form can show them all at once. */
export class FieldErrors {
  private readonly errors: FieldError[] = [];

  add(field: string, message: string, code: FieldErrorCode = FieldErrorCode.INVALID, extra: Partial<FieldError> = {}) {
    this.errors.push({ field, code, message, ...extra });
  }

  throwIfAny() {
    if (this.errors.length > 0) {
      throw new ClinicError(ErrorCode.VALIDATION_FAILED, 'Some fields need attention.', { fieldErrors: this.errors });
    }
  }
}
