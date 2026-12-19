import type { RegisterPatientInput } from '@clinic/contracts';
import { isCalendarDate } from '../common/clinic-time.js';
import { FieldErrors } from '../common/errors.js';
import { FieldErrorCode } from '@clinic/contracts';

const NAME = /^(?=.*\p{L})[\p{L}\p{M} '’-]+$/u;
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;
const E164 = /^\+[1-9]\d{7,14}$/;
const MAX_AGE_YEARS = 120;

/** Returns the number in E.164 form, or null when it is not valid. */
export function normalizePhone(input: string): string | null {
  const phone = input.replace(/[\s()-]/g, '');
  if (INDIAN_MOBILE.test(phone)) return `+91${phone}`;
  if (phone.startsWith('+91')) return INDIAN_MOBILE.test(phone.slice(3)) ? phone : null;
  return E164.test(phone) ? phone : null;
}

/** Trims and normalizes the input. Throws VALIDATION_FAILED listing every bad field. */
export function parsePatientInput(input: RegisterPatientInput, today: string): RegisterPatientInput {
  const errors = new FieldErrors();

  const parseName = (field: 'firstName' | 'lastName', label: string) => {
    const name = input[field].trim();
    if (!name) errors.add(field, `${label} is required.`, FieldErrorCode.REQUIRED);
    else if (name.length > 50) errors.add(field, `${label} can have at most 50 characters.`);
    else if (!NAME.test(name)) errors.add(field, 'Use letters, spaces, hyphens or apostrophes only.');
    return name;
  };
  const firstName = parseName('firstName', 'First name');
  const lastName = parseName('lastName', 'Last name');

  const dateOfBirth = input.dateOfBirth.trim();
  const oldest = `${String(Number(today.slice(0, 4)) - MAX_AGE_YEARS).padStart(4, '0')}${today.slice(4)}`;
  if (!dateOfBirth) errors.add('dateOfBirth', 'Date of birth is required.', FieldErrorCode.REQUIRED);
  else if (!isCalendarDate(dateOfBirth)) errors.add('dateOfBirth', 'Enter a valid date of birth.');
  else if (dateOfBirth > today) errors.add('dateOfBirth', 'Date of birth can’t be in the future.');
  else if (dateOfBirth < oldest) {
    errors.add('dateOfBirth', `Date of birth can’t be more than ${MAX_AGE_YEARS} years ago.`);
  }

  const email = input.email.trim().toLowerCase();
  if (!email) errors.add('email', 'Email is required.', FieldErrorCode.REQUIRED);
  else if (email.length > 254 || !EMAIL.test(email)) errors.add('email', 'Enter a valid email address.');

  const phone = normalizePhone(input.phone);
  if (!input.phone.trim()) errors.add('phone', 'Mobile number is required.', FieldErrorCode.REQUIRED);
  else if (!phone) {
    errors.add('phone', 'Enter a 10-digit mobile number starting with 6 to 9, or one with a + country code.');
  }

  errors.throwIfAny();
  return { firstName, lastName, dateOfBirth, email, phone: phone! };
}
