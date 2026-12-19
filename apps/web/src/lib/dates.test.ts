import { describe, expect, it } from 'vitest';
import { addDays, formatTime12, formatTime24, isValidLocalDate, localDateOf, todayIn, weekdayOf, zonedToUtc } from './dates';

const IST = 'Asia/Kolkata';

describe('dates', () => {
  it('converts clinic wall-clock time to UTC', () => {
    expect(zonedToUtc('2026-12-21', '10:00', IST)).toBe('2026-12-21T04:30:00.000Z');
    expect(zonedToUtc('2026-12-21', '00:00', IST)).toBe('2026-12-20T18:30:00.000Z');
  });

  it('works for zones with daylight saving', () => {
    expect(zonedToUtc('2026-07-01', '09:00', 'Europe/London')).toBe('2026-07-01T08:00:00.000Z');
    expect(zonedToUtc('2026-12-01', '09:00', 'Europe/London')).toBe('2026-12-01T09:00:00.000Z');
  });

  it('finds the clinic date of an instant, not the browser date', () => {
    expect(todayIn(IST, new Date('2026-12-19T19:00:00Z'))).toBe('2026-12-20');
    expect(localDateOf('2026-12-20T18:29:00.000Z', IST)).toBe('2026-12-20');
  });

  it('formats times in the clinic zone', () => {
    expect(formatTime12('2026-12-21T04:30:00.000Z', IST)).toBe('10:00 AM');
    expect(formatTime24('2026-12-21T09:30:00.000Z', IST)).toBe('15:00');
  });

  it('does calendar arithmetic on LocalDate strings', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(weekdayOf('2026-12-21')).toBe('MON');
    expect(weekdayOf('2026-12-20')).toBe('SUN');
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('2028-02-29')).toBe(true);
  });
});
