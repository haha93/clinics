import type { ClinicSettings } from '@clinic/contracts';
import { Query, Resolver } from '@nestjs/graphql';
import { AnyStaff } from '../auth/access.js';
import { ClinicTime } from '../common/clinic-time.js';
import { SLOT_MINUTES } from '../doctors/slots.js';

@Resolver()
export class ClinicResolver {
  constructor(private readonly time: ClinicTime) {}

  @Query()
  @AnyStaff()
  clinic(): ClinicSettings {
    return {
      timeZone: this.time.timeZone,
      slotMinutes: SLOT_MINUTES,
      today: this.time.today(),
      lastBookableDate: this.time.lastBookableDate(),
    };
  }
}
