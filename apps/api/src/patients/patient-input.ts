import { FieldErrorCode, type RegisterPatientInput } from '@clinic/contracts';
import { isCalendarDate } from '../common/clinic-time.js';
import { FieldErrors } from '../common/errors.js';
import { parseEmail, parseName, parsePhone } from '../common/person-input.js';

const MAX_AGE_YEARS = 120;

/** Trims and normalizes the input. Throws VALIDATION_FAILED listing every bad field. */
export function parsePatientInput(input: RegisterPatientInput, today: string): RegisterPatientInput {
  const errors = new FieldErrors();

  const firstName = parseName(errors, 'firstName', 'First name', input.firstName);
  const lastName = parseName(errors, 'lastName', 'Last name', input.lastName);

  const dateOfBirth = input.dateOfBirth.trim();
  const oldest = `${String(Number(today.slice(0, 4)) - MAX_AGE_YEARS).padStart(4, '0')}${today.slice(4)}`;
  if (!dateOfBirth) errors.add('dateOfBirth', 'Date of birth is required.', FieldErrorCode.REQUIRED);
  else if (!isCalendarDate(dateOfBirth)) errors.add('dateOfBirth', 'Enter a valid date of birth.');
  else if (dateOfBirth > today) errors.add('dateOfBirth', 'Date of birth can’t be in the future.');
  else if (dateOfBirth < oldest) {
    errors.add('dateOfBirth', `Date of birth can’t be more than ${MAX_AGE_YEARS} years ago.`);
  }

  const email = parseEmail(errors, input.email);
  const phone = parsePhone(errors, input.phone);

  errors.throwIfAny();
  return { firstName, lastName, dateOfBirth, email, phone };
}
