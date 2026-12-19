import { addDays, weekdayOf, type ClinicTime } from '../common/clinic-time.js';
import type { ScheduleBlockDoc, UnavailabilityDoc } from '../database/documents.js';

export const SLOT_MINUTES = 30;
const SLOT_MS = SLOT_MINUTES * 60_000;

export interface TimeRange {
  start: Date;
  end: Date;
}

export const overlaps = (a: TimeRange, b: TimeRange) => a.start < b.end && a.end > b.start;

/** Every slot in the doctor's hours on a date, booked or not, in time order. */
export function slotsOn(date: string, schedule: ScheduleBlockDoc[], time: ClinicTime): TimeRange[] {
  const day = weekdayOf(date);
  return schedule
    .filter((block) => block.day === day)
    .flatMap((block) => {
      const blockEnd = time.toInstant(date, block.end).getTime();
      const slots: TimeRange[] = [];
      for (let at = time.toInstant(date, block.start).getTime(); at + SLOT_MS <= blockEnd; at += SLOT_MS) {
        slots.push({ start: new Date(at), end: new Date(at + SLOT_MS) });
      }
      return slots;
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function unavailableRange(
  { date, startTime, endTime }: Pick<UnavailabilityDoc, 'date' | 'startTime' | 'endTime'>,
  time: ClinicTime,
): TimeRange {
  return startTime && endTime
    ? { start: time.toInstant(date, startTime), end: time.toInstant(date, endTime) }
    : time.dayRange(date);
}

export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}
