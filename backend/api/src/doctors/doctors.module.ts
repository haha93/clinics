import type {
  MutationRemoveDoctorUnavailabilityArgs,
  MutationUpdateDoctorScheduleArgs,
  QueryDoctorArgs,
  QueryDoctorAvailabilityArgs,
  QueryDoctorUnavailabilityArgs,
} from '@clinic/contracts';
import { Module } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AdminOnly, AnyStaff, CurrentUser, type SignedInUser } from '../auth/access.js';
import { DoctorsService } from './doctors.service.js';

@Resolver()
export class DoctorsResolver {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Query()
  @AnyStaff()
  doctors() {
    return this.doctorsService.list();
  }

  @Query()
  @AnyStaff()
  doctor(@Args() { id }: QueryDoctorArgs) {
    return this.doctorsService.find(id);
  }

  @Query()
  @AnyStaff()
  doctorAvailability(@Args() { doctorId, from, to }: QueryDoctorAvailabilityArgs) {
    return this.doctorsService.availability(doctorId, from, to);
  }

  @Query()
  @AdminOnly()
  doctorUnavailability(@Args() { doctorId }: QueryDoctorUnavailabilityArgs) {
    return this.doctorsService.upcomingUnavailability(doctorId);
  }

  @Mutation()
  @AdminOnly()
  updateDoctorSchedule(@Args() { input }: MutationUpdateDoctorScheduleArgs, @CurrentUser() user: SignedInUser) {
    return this.doctorsService.updateSchedule(input, user.staff._id);
  }

  @Mutation()
  @AdminOnly()
  removeDoctorUnavailability(@Args() { id }: MutationRemoveDoctorUnavailabilityArgs) {
    return this.doctorsService.removeUnavailability(id);
  }
}

@Module({ providers: [DoctorsService, DoctorsResolver] })
export class DoctorsModule {}
