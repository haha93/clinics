import { FieldErrorCode, type CreateStaffInput } from '@clinic/contracts';
import { isCalendarDate } from '../common/clinic-time.js';
import { FieldErrors } from '../common/errors.js';
import { parseEmail, parseName, parsePhone } from '../common/person-input.js';

const MAX_EXPERIENCE_YEARS = 70;

/** Trims and normalizes the input. Throws VALIDATION_FAILED listing every bad field. */
export function parseStaffInput(input: CreateStaffInput, today: string): CreateStaffInput {
  const errors = new FieldErrors();

  const firstName = parseName(errors, 'firstName', 'First name', input.firstName);
  const lastName = parseName(errors, 'lastName', 'Last name', input.lastName);
  const email = parseEmail(errors, input.email);
  const phone = parsePhone(errors, input.phone);

  const parseText = (field: 'designation' | 'department', label: string) => {
    const text = input[field].trim();
    if (!text) errors.add(field, `${label} is required.`, FieldErrorCode.REQUIRED);
    else if (text.length > 100) errors.add(field, `${label} can have at most 100 characters.`);
    return text;
  };
  const designation = parseText('designation', 'Designation');
  const department = parseText('department', 'Department');

  const dateOfJoining = input.dateOfJoining.trim();
  if (!dateOfJoining) errors.add('dateOfJoining', 'Date of joining is required.', FieldErrorCode.REQUIRED);
  else if (!isCalendarDate(dateOfJoining)) errors.add('dateOfJoining', 'Enter a valid date of joining.');
  else if (dateOfJoining > today) errors.add('dateOfJoining', 'Date of joining can’t be in the future.');

  const { experienceYears, role } = input;
  if (experienceYears < 0 || experienceYears > MAX_EXPERIENCE_YEARS) {
    errors.add('experienceYears', `Experience must be between 0 and ${MAX_EXPERIENCE_YEARS} years.`);
  }

  errors.throwIfAny();
  return { firstName, lastName, email, phone, designation, department, dateOfJoining, experienceYears, role };
}
