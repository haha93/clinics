import { ErrorCode, FieldErrorCode } from '@clinic/contracts';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { normalizePhone } from '../src/patients/patient-input.js';
import { Harness, REGISTER } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());

const valid = {
  firstName: '  Anne-Marie ',
  lastName: 'O’Brien',
  dateOfBirth: '1988-03-14',
  email: 'Anne.Marie@Example.com',
  phone: '98765 43210',
};
const register = (overrides: object) => h.as('RECEPTIONIST', REGISTER, { input: { ...valid, ...overrides } });

describe('registering a patient', () => {
  it('stores clean values and returns a code', async () => {
    const { data } = await register({});
    expect(data.registerPatient).toMatchObject({
      patientCode: expect.stringMatching(/^P\d{6}$/),
      firstName: 'Anne-Marie',
      email: 'anne.marie@example.com',
      phone: '+919876543210',
    });
  });

  it('reports every bad field at once', async () => {
    const { error } = await register({
      firstName: 'Ananya3',
      lastName: ' ',
      dateOfBirth: '2026-02-30',
      email: 'ananya@example',
      phone: '12345',
    });
    expect(error?.code).toBe(ErrorCode.VALIDATION_FAILED);
    expect(error?.fieldErrors?.map((e) => [e.field, e.code])).toEqual([
      ['firstName', FieldErrorCode.INVALID],
      ['lastName', FieldErrorCode.REQUIRED],
      ['dateOfBirth', FieldErrorCode.INVALID],
      ['email', FieldErrorCode.INVALID],
      ['phone', FieldErrorCode.INVALID],
    ]);
  });

  it.each([
    ['2026-12-20', false],
    ['2026-12-19', true],
    ['1906-12-19', true],
    ['1906-12-18', false],
  ])('date of birth %s is accepted: %s', async (dateOfBirth, accepted) => {
    const { error } = await register({ dateOfBirth });
    const rejected = error?.fieldErrors?.some((e) => e.field === 'dateOfBirth') ?? false;
    expect(rejected).toBe(!accepted);
  });

  it('checks email and mobile independently and names the existing patient', async () => {
    const existing = await h.patient({ email: 'taken@example.com', phone: '9111111111' });
    const existingPatient = { id: existing.id, patientCode: existing.patientCode };

    const both = await register({ email: 'TAKEN@example.com', phone: '+91 91111 11111' });
    expect(both.error?.fieldErrors).toMatchObject([
      { field: 'email', code: FieldErrorCode.ALREADY_REGISTERED, existingPatient },
      { field: 'phone', code: FieldErrorCode.ALREADY_REGISTERED, existingPatient },
    ]);
    const phoneOnly = await register({ email: 'new@example.com', phone: '9111111111' });
    expect(phoneOnly.error?.fieldErrors?.map((e) => e.field)).toEqual(['phone']);
  });

  it('lets only one of several simultaneous registrations through', async () => {
    const input = { email: 'race@example.com', phone: '9222222222' };
    const results = await Promise.all(Array.from({ length: 8 }, () => register(input)));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(results.filter((r) => r.error?.code === ErrorCode.VALIDATION_FAILED)).toHaveLength(7);
  });
});

it.each([
  ['9876543210', '+919876543210'],
  ['+44 7700 900123', '+447700900123'],
  ['5876543210', null],
  ['+915876543210', null],
  ['98765abc10', null],
])('phone %s becomes %s', (input, expected) => {
  expect(normalizePhone(input)).toBe(expected);
});

describe('listing patients', () => {
  const LIST = `query ($search: String, $page: Int, $pageSize: Int) {
    patients(search: $search, page: $page, pageSize: $pageSize) {
      items { firstName lastName patientCode } pageInfo { page pageSize totalItems totalPages }
    }
  }`;
  const list = async (variables: object) => (await h.as('RECEPTIONIST', LIST, variables)).data.patients;

  beforeAll(async () => {
    for (const [firstName, lastName] of [['Zed', 'Quill'], ['adam', 'quill'], ['Quilla', 'Abel']]) {
      await h.patient({ firstName, lastName });
    }
  });

  it('searches both names without regard to case, sorted by last name', async () => {
    const { items } = await list({ search: 'QUILL' });
    expect(items.map((p: any) => p.firstName)).toEqual(['Quilla', 'adam', 'Zed']);
  });

  it('finds a full name and a patient code', async () => {
    const [zed] = (await list({ search: 'zed quill' })).items;
    expect(zed.firstName).toBe('Zed');
    expect((await list({ search: zed.patientCode.toLowerCase() })).items).toEqual([zed]);
  });

  it('treats special characters as plain text', async () => {
    expect((await list({ search: '.*' })).items).toEqual([]);
  });

  it('returns pages', async () => {
    const result = await list({ search: 'quill', page: 2, pageSize: 2 });
    expect(result.items).toHaveLength(1);
    expect(result.pageInfo).toEqual({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });
  });

  it.each([{ page: 0 }, { pageSize: 101 }])('rejects %j', async (variables) => {
    expect((await h.as('RECEPTIONIST', LIST, variables)).error?.code).toBe(ErrorCode.VALIDATION_FAILED);
  });
});
