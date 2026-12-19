import { randomUUID } from 'node:crypto';
import { FieldErrorCode, type Patient, type PatientPage, type RegisterPatientInput } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import { ClinicTime } from '../common/clinic-time.js';
import { FieldErrors } from '../common/errors.js';
import type { Paging } from '../common/paging.js';
import { searchTerms } from '../common/text-search.js';
import { Database, duplicateKeyFields } from '../database/database.js';
import type { PatientDoc } from '../database/documents.js';
import { parsePatientInput } from './patient-input.js';

@Injectable()
export class PatientsService {
  constructor(
    private readonly database: Database,
    private readonly time: ClinicTime,
  ) {}

  async register(input: RegisterPatientInput, staffId: string): Promise<Patient> {
    const details = parsePatientInput(input, this.time.today());
    // Reports both fields at once, and avoids using up a code. The indexes are the guarantee.
    await this.rejectRegistered(details);

    const now = this.time.now();
    const patient: PatientDoc = {
      _id: randomUUID(),
      patientCode: await this.database.nextCode('patient'),
      ...details,
      createdBy: staffId,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await this.database.patients.insertOne(patient);
    } catch (error) {
      // Someone registered the same email or mobile in the meantime.
      if (duplicateKeyFields(error)) await this.rejectRegistered(details);
      throw error;
    }
    return toPatient(patient);
  }

  async find(id: string): Promise<Patient | null> {
    const patient = await this.database.patients.findOne({ _id: id });
    return patient && toPatient(patient);
  }

  async list(search: string | null | undefined, paging: Paging): Promise<PatientPage> {
    const terms = searchTerms(search ?? '');
    const filter: Filter<PatientDoc> =
      terms.length === 0
        ? {}
        : {
            $or: [
              { patientCode: search!.trim().toUpperCase() },
              { $and: terms.map((term) => ({ $or: [{ firstName: term }, { lastName: term }] })) },
            ],
          };

    const [items, total] = await Promise.all([
      this.database.patients
        .find(filter)
        .collation({ locale: 'en', strength: 2 })
        .sort({ lastName: 1, firstName: 1, _id: 1 })
        .skip(paging.skip)
        .limit(paging.pageSize)
        .toArray(),
      this.database.patients.countDocuments(filter),
    ]);
    return { items: items.map(toPatient), pageInfo: paging.info(total) };
  }

  private async rejectRegistered({ email, phone }: { email: string; phone: string }) {
    const matches = await this.database.patients.find({ $or: [{ email }, { phone }] }).toArray();
    const errors = new FieldErrors();
    const check = (field: 'email' | 'phone', value: string, message: string) => {
      const match = matches.find((patient) => patient[field] === value);
      if (match) {
        errors.add(field, `${message} (${match.patientCode}).`, FieldErrorCode.ALREADY_REGISTERED, {
          existingPatient: { id: match._id, patientCode: match.patientCode },
        });
      }
    };
    check('email', email, 'This email address is already registered');
    check('phone', phone, 'This mobile number is already registered');
    errors.throwIfAny();
  }
}

function toPatient(doc: PatientDoc): Patient {
  return {
    id: doc._id,
    patientCode: doc.patientCode,
    firstName: doc.firstName,
    lastName: doc.lastName,
    dateOfBirth: doc.dateOfBirth,
    email: doc.email,
    phone: doc.phone,
    createdAt: doc.createdAt.toISOString(),
  };
}
