import type { MutationRegisterPatientArgs, QueryPatientArgs, QueryPatientsArgs } from '@clinic/contracts';
import { Module } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AnyStaff, CurrentUser, type SignedInUser } from '../auth/access.js';
import { Paging } from '../common/paging.js';
import { PatientsService } from './patients.service.js';

@Resolver()
export class PatientsResolver {
  constructor(private readonly patientsService: PatientsService) {}

  @Query()
  @AnyStaff()
  patients(@Args() { search, page, pageSize }: QueryPatientsArgs) {
    return this.patientsService.list(search, new Paging(page, pageSize));
  }

  @Query()
  @AnyStaff()
  patient(@Args() { id }: QueryPatientArgs) {
    return this.patientsService.find(id);
  }

  @Mutation()
  @AnyStaff()
  registerPatient(@Args() { input }: MutationRegisterPatientArgs, @CurrentUser() user: SignedInUser) {
    return this.patientsService.register(input, user.staff._id);
  }
}

@Module({ providers: [PatientsService, PatientsResolver] })
export class PatientsModule {}
