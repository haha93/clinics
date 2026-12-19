import type { Me } from '@clinic/contracts';
import { Query, Resolver } from '@nestjs/graphql';
import { AnyStaff, CurrentUser, type SignedInUser } from './access.js';

@Resolver()
export class MeResolver {
  @Query()
  @AnyStaff()
  me(@CurrentUser() { staff, roles }: SignedInUser): Me {
    return {
      id: staff._id,
      staffCode: staff.staffCode,
      firstName: staff.firstName,
      lastName: staff.lastName,
      email: staff.email,
      phone: staff.phone,
      designation: staff.designation,
      department: staff.department,
      dateOfJoining: staff.dateOfJoining,
      experienceYears: staff.experienceYears,
      roles,
    };
  }
}
