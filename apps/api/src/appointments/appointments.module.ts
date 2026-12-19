import type {
  MutationBookAppointmentArgs,
  MutationCancelAppointmentArgs,
  MutationMarkDoctorUnavailableArgs,
  MutationRescheduleAppointmentArgs,
  QueryAppointmentArgs,
  QueryAppointmentsAffectedByUnavailabilityArgs,
  QueryAppointmentsArgs,
} from '@clinic/contracts';
import { Module } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AdminOnly, AnyStaff, CurrentUser, type SignedInUser } from '../auth/access.js';
import { OutboxModule } from '../outbox/outbox.module.js';
import { AppointmentMapper } from './appointment-mapper.js';
import { AppointmentsQuery } from './appointments.query.js';
import { AppointmentsService } from './appointments.service.js';
import { UnavailabilityService } from './unavailability.service.js';

@Resolver()
export class AppointmentsResolver {
  constructor(
    private readonly query: AppointmentsQuery,
    private readonly service: AppointmentsService,
    private readonly unavailability: UnavailabilityService,
  ) {}

  @Query()
  @AnyStaff()
  appointments(@Args() args: QueryAppointmentsArgs) {
    return this.query.list(args);
  }

  @Query()
  @AnyStaff()
  appointment(@Args() { id }: QueryAppointmentArgs) {
    return this.query.find(id);
  }

  @Query()
  @AdminOnly()
  appointmentsAffectedByUnavailability(@Args() { input }: QueryAppointmentsAffectedByUnavailabilityArgs) {
    return this.unavailability.preview(input);
  }

  @Mutation()
  @AnyStaff()
  bookAppointment(@Args() { input }: MutationBookAppointmentArgs, @CurrentUser() user: SignedInUser) {
    return this.service.book(input, user.staff._id);
  }

  @Mutation()
  @AnyStaff()
  rescheduleAppointment(@Args() { input }: MutationRescheduleAppointmentArgs, @CurrentUser() user: SignedInUser) {
    return this.service.reschedule(input, user.staff._id);
  }

  @Mutation()
  @AnyStaff()
  cancelAppointment(@Args() { input }: MutationCancelAppointmentArgs, @CurrentUser() user: SignedInUser) {
    return this.service.cancel(input, user.staff._id);
  }

  @Mutation()
  @AdminOnly()
  markDoctorUnavailable(@Args() { input }: MutationMarkDoctorUnavailableArgs, @CurrentUser() user: SignedInUser) {
    return this.unavailability.mark(input, user.staff._id);
  }
}

@Module({
  imports: [OutboxModule],
  providers: [AppointmentsService, AppointmentsQuery, AppointmentMapper, UnavailabilityService, AppointmentsResolver],
})
export class AppointmentsModule {}
