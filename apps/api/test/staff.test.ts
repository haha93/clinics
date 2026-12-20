import { ErrorCode, FieldErrorCode, type Role } from '@clinic/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { Harness } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());
afterEach(() => {
  h.keycloak.failOn = null;
});

const MEMBER = 'id staffCode firstName lastName email phone active role';
const CREATE = `mutation ($input: CreateStaffInput!) {
  createStaff(input: $input) { staff { ${MEMBER} } temporaryPassword }
}`;
const SET_ROLE = `mutation ($input: SetStaffRoleInput!) { setStaffRole(input: $input) { ${MEMBER} } }`;
const SET_ACTIVE = `mutation ($input: SetStaffActiveInput!) { setStaffActive(input: $input) { ${MEMBER} } }`;
const LIST = `query ($search: String) { staff(search: $search) { items { ${MEMBER} } pageInfo { totalItems } } }`;
const ME = '{ me { staffCode } }';

let next = 0;
const create = (overrides: object = {}) =>
  h.as('ADMIN', CREATE, {
    input: {
      firstName: 'Kiran',
      lastName: 'Das',
      email: `kiran${++next}@clinic.example`,
      phone: '98765 43210',
      designation: 'Front Desk Executive',
      department: 'Reception',
      dateOfJoining: '2026-12-01',
      experienceYears: 2.5,
      role: 'RECEPTIONIST',
      ...overrides,
    },
  });
const created = async (overrides: object = {}) => (await create(overrides)).data.createStaff.staff;
const profile = (email: string) => h.database.staff.findOne({ email });
const setRole = (staffId: string, role: Role) => h.as('ADMIN', SET_ROLE, { input: { staffId, role } });
const setActive = (staffId: string, active: boolean) => h.as('ADMIN', SET_ACTIVE, { input: { staffId, active } });

describe('creating staff', () => {
  it('creates a login with the role and a linked profile without it', async () => {
    const { data } = await create({ email: ' New.Person@Clinic.example ', role: 'ADMIN' });
    const { staff, temporaryPassword } = data.createStaff;
    expect(staff).toMatchObject({
      staffCode: expect.stringMatching(/^S\d{4}$/),
      email: 'new.person@clinic.example',
      phone: '+919876543210',
      active: true,
      role: 'ADMIN',
    });

    const login = h.keycloak.byEmail('new.person@clinic.example')!;
    expect(login).toMatchObject({ username: 'new.person@clinic.example', enabled: true });
    expect(login.roles).toContain('ADMIN');
    expect(login.credentials).toEqual([{ type: 'password', value: temporaryPassword, temporary: true }]);

    const saved = await profile('new.person@clinic.example');
    expect(saved?.authUserId).toBe(login.id);
    expect(saved).not.toHaveProperty('role');
    expect(JSON.stringify(saved)).not.toContain(temporaryPassword);
  });

  it('lets the new person use the app', async () => {
    const staff = await created();
    const token = await h.token({ sub: h.keycloak.byEmail(staff.email)!.id });
    expect((await h.request(ME, {}, token)).data.me.staffCode).toBe(staff.staffCode);
  });

  it('reports every bad field at once', async () => {
    const { error } = await create({
      firstName: '',
      email: 'nope',
      phone: '1',
      designation: ' ',
      dateOfJoining: '2026-12-20',
      experienceYears: -1,
    });
    expect(error?.code).toBe(ErrorCode.VALIDATION_FAILED);
    expect(error?.fieldErrors?.map((e) => e.field)).toEqual([
      'firstName',
      'email',
      'phone',
      'designation',
      'dateOfJoining',
      'experienceYears',
    ]);
  });

  it('refuses an email used by another profile, or only by a Keycloak login', async () => {
    const staff = await created();
    h.keycloak.add('orphan', []);
    for (const email of [staff.email, 'orphan@x.test']) {
      const { error } = await create({ email });
      expect(error?.fieldErrors).toMatchObject([{ field: 'email', code: FieldErrorCode.ALREADY_REGISTERED }]);
    }
  });

  it('shows an email that Keycloak refuses as a field error', async () => {
    const { error } = await create({ email: 'refused@clinic.example' });
    expect(error?.fieldErrors).toMatchObject([{ field: 'email', code: FieldErrorCode.INVALID }]);
  });

  it('leaves no login behind when the role cannot be given', async () => {
    h.keycloak.failOn = /^POST .*role-mappings/;
    expect((await create({ email: 'half@clinic.example' })).error?.code).toBe(ErrorCode.INTERNAL_SERVER_ERROR);
    expect(h.keycloak.byEmail('half@clinic.example')).toBeUndefined();
    expect(await profile('half@clinic.example')).toBeNull();
  });

  it('leaves no login behind when the profile cannot be saved', async () => {
    const insertOne = h.database.staff.insertOne;
    h.database.staff.insertOne = () => Promise.reject(new Error('disk full'));
    try {
      expect((await create({ email: 'half@clinic.example' })).error?.code).toBe(ErrorCode.INTERNAL_SERVER_ERROR);
    } finally {
      h.database.staff.insertOne = insertOne;
    }
    expect(h.keycloak.byEmail('half@clinic.example')).toBeUndefined();
  });
});

describe('changing a role', () => {
  it('replaces the clinic role and keeps the others', async () => {
    const staff = await created();
    const login = h.keycloak.byEmail(staff.email)!;
    expect((await setRole(staff.id, 'ADMIN')).data.setStaffRole.role).toBe('ADMIN');
    expect(login.roles.sort()).toEqual(['ADMIN', 'offline_access']);
    await setRole(staff.id, 'RECEPTIONIST');
    expect(login.roles.sort()).toEqual(['RECEPTIONIST', 'offline_access']);
  });

  it('refuses an unknown person, and a person without a login', async () => {
    expect((await setRole('nobody', 'ADMIN')).error?.code).toBe(ErrorCode.STAFF_NOT_FOUND);
    const staff = await created();
    h.keycloak.users.delete(h.keycloak.byEmail(staff.email)!.id);
    expect((await setRole(staff.id, 'ADMIN')).error?.code).toBe(ErrorCode.STAFF_NOT_FOUND);
  });
});

describe('deactivating', () => {
  it('blocks a token that is still valid, disables the login and can be undone', async () => {
    const staff = await created();
    const login = h.keycloak.byEmail(staff.email)!;
    const token = await h.token({ sub: login.id });

    expect((await setActive(staff.id, false)).data.setStaffActive).toMatchObject({ active: false, role: 'RECEPTIONIST' });
    expect(login).toMatchObject({ enabled: false, loggedOut: true, email: staff.email });
    expect((await h.request(ME, {}, token)).error?.code).toBe(ErrorCode.STAFF_PROFILE_NOT_FOUND);

    await setActive(staff.id, true);
    expect(login.enabled).toBe(true);
    expect((await h.request(ME, {}, token)).error).toBeUndefined();
  });

  it('still blocks the person when Keycloak fails', async () => {
    const staff = await created();
    h.keycloak.failOn = /^PUT /;
    expect((await setActive(staff.id, false)).error?.code).toBe(ErrorCode.INTERNAL_SERVER_ERROR);
    expect((await profile(staff.email))?.active).toBe(false);
  });
});

it('does not let admins change their own access', async () => {
  expect((await setRole(h.admin._id, 'RECEPTIONIST')).error?.code).toBe(ErrorCode.CANNOT_CHANGE_OWN_ACCESS);
  expect((await setActive(h.admin._id, false)).error?.code).toBe(ErrorCode.CANNOT_CHANGE_OWN_ACCESS);
});

describe('listing staff', () => {
  const list = async (search?: string) => (await h.as('ADMIN', LIST, { search })).data.staff;

  it('shows roles from Keycloak, and none for a login that is gone', async () => {
    const staff = await created({ firstName: 'Zoya', lastName: 'Aziz' });
    expect((await list('zoya')).items).toEqual([staff]);
    h.keycloak.users.delete(h.keycloak.byEmail(staff.email)!.id);
    expect((await list('zoya')).items[0].role).toBeNull();
  });

  it('finds people by whole code or email', async () => {
    const staff = await created();
    expect((await list(staff.staffCode.toLowerCase())).items).toEqual([staff]);
    expect((await list(staff.email.toUpperCase())).items).toEqual([staff]);
  });
});

it('reuses its Keycloak token', () => {
  expect(h.keycloak.tokensIssued).toBe(1);
});
