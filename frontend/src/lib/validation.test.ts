import { describe, expect, it } from 'vitest';
import { formatPhone, normalizePhone, patientSchema } from './validation';

describe('normalizePhone', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['9876543210', '+919876543210'],
    ['+44 7700 900123', '+447700900123'],
    ['+91-98765-43210', '+919876543210'],
  ])('%s -> %s', (raw, e164) => expect(normalizePhone(raw)).toBe(e164));

  it.each(['5876543210', '98765', '+0123456789', 'abc'])('rejects %s', (raw) => expect(normalizePhone(raw)).toBeNull());

  it('formats Indian numbers for display', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210');
    expect(formatPhone('+447700900123')).toBe('+447700900123');
  });
});

describe('patientSchema', () => {
  const schema = patientSchema('2026-12-19');
  const valid = { firstName: ' Ananya ', lastName: "D'Souza-Rao", dateOfBirth: '1988-03-14', email: 'Ananya.Rao@Example.com', phone: '98765 43210' };

  it('trims, lowercases the email and stores the phone in E.164', () => {
    expect(schema.parse(valid)).toEqual({
      firstName: 'Ananya',
      lastName: "D'Souza-Rao",
      dateOfBirth: '1988-03-14',
      email: 'ananya.rao@example.com',
      phone: '+919876543210',
    });
  });

  it.each([
    ['firstName', 'Ananya3', 'Use letters, spaces, hyphens or apostrophes only.'],
    ['firstName', 'A'.repeat(51), 'First name can be at most 50 characters.'],
    ['dateOfBirth', '2026-12-20', 'Date of birth can’t be in the future.'],
    ['dateOfBirth', '1900-01-01', 'Date of birth can’t be more than 120 years ago.'],
    ['email', 'ananya.rao@example', 'Enter a valid email address.'],
    ['phone', '12345', 'Enter a 10-digit mobile number, or a number with a + country code.'],
    ['lastName', '   ', 'Last name is required.'],
  ])('rejects %s = %j', (field, value, message) => {
    const result = schema.safeParse({ ...valid, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues.find((i) => i.path[0] === field)?.message).toBe(message);
  });
});
