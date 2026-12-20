import { FieldErrorCode } from '@clinic/contracts';
import type { FieldErrors } from './errors.js';

const NAME = /^(?=.*\p{L})[\p{L}\p{M} '’-]+$/u;
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;
const E164 = /^\+[1-9]\d{7,14}$/;

// Each parser returns the clean value and adds any problem to `errors`.

export function parseName(errors: FieldErrors, field: string, label: string, input: string): string {
  const name = input.trim();
  if (!name) errors.add(field, `${label} is required.`, FieldErrorCode.REQUIRED);
  else if (name.length > 50) errors.add(field, `${label} can have at most 50 characters.`);
  else if (!NAME.test(name)) errors.add(field, 'Use letters, spaces, hyphens or apostrophes only.');
  return name;
}

export function parseEmail(errors: FieldErrors, input: string): string {
  const email = input.trim().toLowerCase();
  if (!email) errors.add('email', 'Email is required.', FieldErrorCode.REQUIRED);
  else if (email.length > 254 || !EMAIL.test(email)) errors.add('email', 'Enter a valid email address.');
  return email;
}

/** Returns the number in E.164 form, or null when it is not valid. */
export function normalizePhone(input: string): string | null {
  const phone = input.replace(/[\s()-]/g, '');
  if (INDIAN_MOBILE.test(phone)) return `+91${phone}`;
  if (phone.startsWith('+91')) return INDIAN_MOBILE.test(phone.slice(3)) ? phone : null;
  return E164.test(phone) ? phone : null;
}

export function parsePhone(errors: FieldErrors, input: string): string {
  const phone = normalizePhone(input);
  if (!input.trim()) errors.add('phone', 'Mobile number is required.', FieldErrorCode.REQUIRED);
  else if (!phone) {
    errors.add('phone', 'Enter a 10-digit mobile number starting with 6 to 9, or one with a + country code.');
  }
  return phone ?? '';
}
