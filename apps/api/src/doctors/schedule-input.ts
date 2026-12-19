import { FieldErrorCode, type ScheduleBlockInput } from '@clinic/contracts';
import { WEEKDAYS } from '../common/clinic-time.js';
import { FieldErrors } from '../common/errors.js';
import type { ScheduleBlockDoc } from '../database/documents.js';

/** HH:mm on the hour or half hour. These strings sort in time order. */
const HALF_HOUR = /^([01]\d|2[0-3]):(00|30)$/;

/** Checks one start and end pair. Returns whether both are usable. */
export function checkTimeRange(start: string, end: string, errors: FieldErrors, startField: string, endField: string) {
  const startOk = HALF_HOUR.test(start);
  const endOk = HALF_HOUR.test(end);
  if (!startOk) errors.add(startField, 'Use a time on :00 or :30.');
  if (!endOk) errors.add(endField, 'Use a time on :00 or :30.');
  if (!startOk || !endOk) return false;
  if (end <= start) {
    errors.add(endField, 'The end must be after the start.');
    return false;
  }
  return true;
}

/** Returns the blocks ordered by weekday and time. Throws VALIDATION_FAILED for bad ones. */
export function parseSchedule(blocks: ScheduleBlockInput[]): ScheduleBlockDoc[] {
  const errors = new FieldErrors();
  const usable: (ScheduleBlockDoc & { index: number })[] = [];
  blocks.forEach(({ day, start, end }, index) => {
    const path = `weeklySchedule.${index}`;
    if (checkTimeRange(start, end, errors, `${path}.start`, `${path}.end`)) usable.push({ day, start, end, index });
  });

  usable.sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.start.localeCompare(b.start));
  let widest: (typeof usable)[number] | undefined;
  for (const block of usable) {
    if (widest?.day === block.day && block.start < widest.end) {
      errors.add(
        `weeklySchedule.${block.index}.start`,
        `${block.start} – ${block.end} overlaps ${widest.start} – ${widest.end}. Blocks on the same day can’t overlap.`,
        FieldErrorCode.OVERLAP,
      );
    }
    if (widest?.day !== block.day || block.end > widest.end) widest = block;
  }

  errors.throwIfAny();
  return usable.map(({ day, start, end }) => ({ day, start, end }));
}
