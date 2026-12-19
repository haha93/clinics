import { Weekday } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { ClinicConfig } from '../config.js';
import { Clock } from './clock.js';

/** Monday first, matching Luxon's weekday numbers 1 to 7. */
export const WEEKDAYS: readonly Weekday[] = [
  Weekday.MON,
  Weekday.TUE,
  Weekday.WED,
  Weekday.THU,
  Weekday.FRI,
  Weekday.SAT,
  Weekday.SUN,
];

const DATE_FORMAT = 'yyyy-MM-dd';

export function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value, { zone: 'utc' }).isValid;
}

export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: 'utc' }).plus({ days }).toFormat(DATE_FORMAT);
}

export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[DateTime.fromISO(date, { zone: 'utc' }).weekday - 1]!;
}

/** Converts between clinic-local dates and times and UTC instants. */
@Injectable()
export class ClinicTime {
  readonly timeZone: string;
  private readonly bookingWindowDays: number;

  constructor(
    private readonly clock: Clock,
    config: ClinicConfig,
  ) {
    this.timeZone = config.timeZone;
    this.bookingWindowDays = config.bookingWindowDays;
  }

  now(): Date {
    return this.clock.now();
  }

  today(): string {
    return this.dateOf(this.now());
  }

  lastBookableDate(): string {
    return addDays(this.today(), this.bookingWindowDays);
  }

  /** The clinic date on which an instant falls. */
  dateOf(instant: Date): string {
    return DateTime.fromJSDate(instant, { zone: this.timeZone }).toFormat(DATE_FORMAT);
  }

  toInstant(date: string, time = '00:00'): Date {
    return DateTime.fromISO(`${date}T${time}`, { zone: this.timeZone }).toJSDate();
  }

  /** From midnight up to, but not including, the next midnight. */
  dayRange(date: string): { start: Date; end: Date } {
    return { start: this.toInstant(date), end: this.toInstant(addDays(date, 1)) };
  }
}
