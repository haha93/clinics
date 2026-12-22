import { randomBytes, randomUUID } from 'node:crypto';
import {
  ErrorCode,
  FieldErrorCode,
  type CreateStaffInput,
  type CreateStaffResult,
  type Role,
  type StaffMember,
  type StaffPage,
} from '@clinic/contracts';
import { Injectable, Logger } from '@nestjs/common';
import type { Filter } from 'mongodb';
import { ClinicTime } from '../common/clinic-time.js';
import { ClinicError, notFound } from '../common/errors.js';
import type { Paging } from '../common/paging.js';
import { searchTerms } from '../common/text-search.js';
import { Database, duplicateKeyFields } from '../database/database.js';
import type { StaffDoc } from '../database/documents.js';
import { parseStaffInput } from './staff-input.js';
import { EmailRefusedError, EmailTakenError, LoginNotFoundError, StaffLogins } from './staff-logins.js';

/** The profile lives in MongoDB. The login, password and role live in Keycloak. */
@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);

  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
    private readonly logins: StaffLogins,
  ) {}

  async list(search: string | null | undefined, paging: Paging): Promise<StaffPage> {
    const terms = searchTerms(search ?? '');
    const filter: Filter<StaffDoc> =
      terms.length === 0
        ? {}
        : {
            $or: [
              { staffCode: search!.trim().toUpperCase() },
              { email: search!.trim().toLowerCase() },
              { $and: terms.map((term) => ({ $or: [{ firstName: term }, { lastName: term }] })) },
            ],
          };
    const [docs, total] = await Promise.all([
      this.database.staff
        .find(filter)
        .collation({ locale: 'en', strength: 2 })
        .sort({ lastName: 1, firstName: 1, _id: 1 })
        .skip(paging.skip)
        .limit(paging.pageSize)
        .toArray(),
      this.database.staff.countDocuments(filter),
    ]);
    const items = await Promise.all(docs.map((doc) => this.withRole(doc)));
    return { items, pageInfo: paging.info(total) };
  }

  async create(input: CreateStaffInput): Promise<CreateStaffResult> {
    const { role, ...details } = parseStaffInput(input, this.time.today());
    if (await this.database.staff.findOne({ email: details.email })) throw emailTaken();

    const temporaryPassword = randomBytes(12).toString('base64url');
    const authUserId = await this.createLogin({ ...details, role, temporaryPassword });
    const now = this.time.now();
    try {
      const doc: StaffDoc = {
        _id: randomUUID(),
        staffCode: await this.database.nextCode('staff'),
        authUserId,
        ...details,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      await this.database.staff.insertOne(doc);
      return { staff: toStaffMember(doc, role), temporaryPassword };
    } catch (error) {
      // Without its profile the login is useless, and it would keep the email taken.
      await this.logins.remove(authUserId).catch((cause: unknown) => {
        this.logger.error(`Delete Keycloak user ${authUserId} by hand: it has no staff profile. ${String(cause)}`);
      });
      throw duplicateKeyFields(error)?.includes('email') ? emailTaken() : error;
    }
  }

  async setRole(staffId: string, role: Role, adminId: string): Promise<StaffMember> {
    const doc = await this.findOther(staffId, adminId);
    await this.changeLogin(() => this.logins.setRole(doc.authUserId, role));
    return toStaffMember(doc, role);
  }

  async setActive(staffId: string, active: boolean, adminId: string): Promise<StaffMember> {
    const doc = await this.findOther(staffId, adminId);
    const saveProfile = () =>
      this.database.staff.updateOne({ _id: staffId }, { $set: { active, updatedAt: this.time.now() } });
    const saveLogin = () => this.changeLogin(() => this.logins.setEnabled(doc.authUserId, active));

    // The API refuses an inactive profile. So if the second step fails, the person stays
    // blocked either way, and doing it again finishes the job.
    if (active) {
      await saveLogin();
      await saveProfile();
    } else {
      await saveProfile();
      await saveLogin();
    }
    return this.withRole({ ...doc, active });
  }

  private async findOther(staffId: string, adminId: string): Promise<StaffDoc> {
    if (staffId === adminId) {
      throw new ClinicError(ErrorCode.CANNOT_CHANGE_OWN_ACCESS, 'You can’t change your own access. Ask another admin.');
    }
    const doc = await this.database.staff.findOne({ _id: staffId });
    if (!doc) throw notFound.staff();
    return doc;
  }

  private async withRole(doc: StaffDoc): Promise<StaffMember> {
    return toStaffMember(doc, await this.logins.roleOf(doc.authUserId));
  }

  private async createLogin(login: Parameters<StaffLogins['create']>[0]): Promise<string> {
    try {
      return await this.logins.create(login);
    } catch (error) {
      if (error instanceof EmailTakenError) throw emailTaken();
      if (error instanceof EmailRefusedError) throw emailProblem('Enter a valid email address.');
      throw error;
    }
  }

  private async changeLogin(change: () => Promise<void>): Promise<void> {
    try {
      await change();
    } catch (error) {
      if (error instanceof LoginNotFoundError) {
        throw new ClinicError(ErrorCode.STAFF_NOT_FOUND, 'This person’s login no longer exists in Keycloak.');
      }
      throw error;
    }
  }
}

function emailProblem(message: string, code: FieldErrorCode = FieldErrorCode.INVALID): ClinicError {
  return new ClinicError(ErrorCode.VALIDATION_FAILED, 'Some fields need attention.', {
    fieldErrors: [{ field: 'email', code, message }],
  });
}

const emailTaken = () => emailProblem('Another login already uses this email address.', FieldErrorCode.ALREADY_REGISTERED);

function toStaffMember(doc: StaffDoc, role: Role | null): StaffMember {
  return {
    id: doc._id,
    staffCode: doc.staffCode,
    firstName: doc.firstName,
    lastName: doc.lastName,
    email: doc.email,
    phone: doc.phone,
    designation: doc.designation,
    department: doc.department,
    dateOfJoining: doc.dateOfJoining,
    experienceYears: doc.experienceYears,
    active: doc.active,
    role,
  };
}
