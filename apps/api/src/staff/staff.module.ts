import type {
  MutationCreateStaffArgs,
  MutationSetStaffActiveArgs,
  MutationSetStaffRoleArgs,
  QueryStaffArgs,
} from '@clinic/contracts';
import { Module } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AdminOnly, CurrentUser, type SignedInUser } from '../auth/access.js';
import { Paging } from '../common/paging.js';
import { StaffLogins } from './staff-logins.js';
import { StaffService } from './staff.service.js';

@Resolver()
export class StaffResolver {
  constructor(private readonly staffService: StaffService) {}

  @Query()
  @AdminOnly()
  staff(@Args() { search, page, pageSize }: QueryStaffArgs) {
    return this.staffService.list(search, new Paging(page, pageSize));
  }

  @Mutation()
  @AdminOnly()
  createStaff(@Args() { input }: MutationCreateStaffArgs) {
    return this.staffService.create(input);
  }

  @Mutation()
  @AdminOnly()
  setStaffRole(@Args() { input }: MutationSetStaffRoleArgs, @CurrentUser() admin: SignedInUser) {
    return this.staffService.setRole(input.staffId, input.role, admin.staff._id);
  }

  @Mutation()
  @AdminOnly()
  setStaffActive(@Args() { input }: MutationSetStaffActiveArgs, @CurrentUser() admin: SignedInUser) {
    return this.staffService.setActive(input.staffId, input.active, admin.staff._id);
  }
}

@Module({ providers: [StaffLogins, StaffService, StaffResolver] })
export class StaffModule {}
