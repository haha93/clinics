import { z } from 'zod';
import { addDays, isValidLocalDate } from './dates';

/** Same rules as the server (docs/requirements.md FR-01). The server has the final say. */

const NAME = /^[\p{L}\p{M} '’-]+$/u;

export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s().-]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact;
  if (/^[6-9]\d{9}$/.test(compact)) return `+91${compact}`;
  return null;
}

/** "+91 98765 43210" for an E.164 number; other countries are shown as stored. */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

const nameField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(50, `${label} can be at most 50 characters.`)
    .regex(NAME, 'Use letters, spaces, hyphens or apostrophes only.');

/** `today` is the clinic's today (LocalDate), so "not in the future" matches the server. */
export function patientSchema(today: string) {
  const oldest = addDays(today, -Math.round(120 * 365.25));
  return z.object({
    firstName: nameField('First name'),
    lastName: nameField('Last name'),
    dateOfBirth: z
      .string()
      .min(1, 'Date of birth is required.')
      .refine(isValidLocalDate, 'Enter a real date.')
      .refine((v) => !isValidLocalDate(v) || v <= today, 'Date of birth can’t be in the future.')
      .refine((v) => !isValidLocalDate(v) || v >= oldest, 'Date of birth can’t be more than 120 years ago.'),
    email: z
      .string()
      .trim()
      .min(1, 'Email is required.')
      .max(254, 'Email can be at most 254 characters.')
      .pipe(z.email('Enter a valid email address.'))
      .transform((v) => v.toLowerCase()),
    phone: z
      .string()
      .trim()
      .min(1, 'Mobile is required.')
      .refine((v) => normalizePhone(v) !== null, 'Enter a 10-digit mobile number, or a number with a + country code.')
      .transform((v) => normalizePhone(v) ?? v),
  });
}

export type PatientFormInput = z.input<ReturnType<typeof patientSchema>>;
export type PatientFormOutput = z.output<ReturnType<typeof patientSchema>>;
