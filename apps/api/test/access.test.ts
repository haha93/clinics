import { randomUUID } from 'node:crypto';
import { ErrorCode } from '@clinic/contracts';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { generateKeyPair, SignJWT } from 'jose';
import { ClinicConfig } from '../src/config.js';
import { Harness } from './harness.js';

const ME = '{ me { staffCode firstName roles } }';
const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());

describe('signing in', () => {
  it('returns the staff profile with the roles from the token', async () => {
    const { data } = await h.as('ADMIN', ME);
    expect(data.me).toEqual({ staffCode: 'S0002', firstName: 'Neha', roles: ['ADMIN'] });
  });

  it('refuses a request without a token', async () => {
    expect((await h.request(ME, {})).error?.code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it.each([
    ['an expired token', { expires: '-1m' }],
    ['another audience', { audience: 'other-api' }],
    ['another issuer', { issuer: 'http://elsewhere.test' }],
  ])('refuses %s', async (_, claims) => {
    expect((await h.request(ME, {}, await h.token(claims))).error?.code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it('refuses a token signed with another key', async () => {
    const { privateKey } = await generateKeyPair('RS256');
    const config = h.app.get(ClinicConfig);
    const forged = await new SignJWT({ realm_access: { roles: ['ADMIN'] } })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setSubject(h.admin.authUserId)
      .setIssuer(config.authIssuer)
      .setAudience(config.authAudience)
      .setExpirationTime('5m')
      .sign(privateKey);
    expect((await h.request(ME, {}, forged)).error?.code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it('refuses a login with no staff profile', async () => {
    const { error } = await h.request(ME, {}, await h.token({ sub: randomUUID() }));
    expect(error?.code).toBe(ErrorCode.STAFF_PROFILE_NOT_FOUND);
  });

  it('refuses a login with neither role', async () => {
    const { error } = await h.request(ME, {}, await h.token({ roles: ['offline_access'] }));
    expect(error?.code).toBe(ErrorCode.FORBIDDEN);
  });
});

describe('admin-only operations', () => {
  const unavailable = { input: { doctorId: 'x', date: '2026-12-21', reason: 'x' } };
  it.each([
    ['notifications', '{ notifications { pageInfo { page } } }', {}],
    ['doctorUnavailability', '{ doctorUnavailability(doctorId: "x") { id } }', {}],
    [
      'appointmentsAffectedByUnavailability',
      'query ($input: MarkDoctorUnavailableInput!) { appointmentsAffectedByUnavailability(input: $input) { id } }',
      unavailable,
    ],
    ['updateDoctorSchedule', 'mutation { updateDoctorSchedule(input: { doctorId: "x", weeklySchedule: [] }) { id } }', {}],
    [
      'markDoctorUnavailable',
      'mutation ($input: MarkDoctorUnavailableInput!) { markDoctorUnavailable(input: $input) { unavailability { id } } }',
      unavailable,
    ],
    ['removeDoctorUnavailability', 'mutation { removeDoctorUnavailability(id: "x") }', {}],
    ['staff', '{ staff { items { role } } }', {}],
    [
      'createStaff',
      'mutation ($input: CreateStaffInput!) { createStaff(input: $input) { temporaryPassword } }',
      {
        input: {
          firstName: '',
          lastName: '',
          email: '',
          phone: '',
          designation: '',
          department: '',
          dateOfJoining: '',
          experienceYears: 0,
          role: 'ADMIN',
        },
      },
    ],
    ['setStaffRole', 'mutation { setStaffRole(input: { staffId: "x", role: ADMIN }) { id } }', {}],
    ['setStaffActive', 'mutation { setStaffActive(input: { staffId: "x", active: false }) { id } }', {}],
  ])('refuses a receptionist on %s', async (_, query, variables) => {
    expect((await h.as('RECEPTIONIST', query, variables)).error?.code).toBe(ErrorCode.FORBIDDEN);
    expect((await h.as('ADMIN', query, variables)).error?.code).not.toBe(ErrorCode.FORBIDDEN);
  });
});

it('hides the details of unexpected errors', async () => {
  const find = h.database.patients.findOne;
  h.database.patients.findOne = () => Promise.reject(new Error('secret host name'));
  try {
    const { error } = await h.as('ADMIN', '{ patient(id: "x") { id } }');
    expect(error?.code).toBe(ErrorCode.INTERNAL_SERVER_ERROR);
    expect(JSON.stringify(error)).not.toContain('secret');
  } finally {
    h.database.patients.findOne = find;
  }
});
