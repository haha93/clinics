import { Injectable } from '@nestjs/common';

/** The only source of "now" for business rules, so tests can set the time. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
