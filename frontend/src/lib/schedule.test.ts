import { describe, expect, it } from 'vitest';
import { scheduleSummary } from './schedule';

describe('scheduleSummary', () => {
  it('groups consecutive days with the same hours', () => {
    const blocks = [
      ...(['MON', 'TUE', 'WED', 'THU', 'FRI'] as const).flatMap((day) => [
        { day, start: '09:00', end: '13:00' },
        { day, start: '14:00', end: '17:00' },
      ]),
      { day: 'SAT' as const, start: '09:00', end: '13:00' },
    ];
    expect(scheduleSummary(blocks)).toBe('Mon–Fri 9–1, 2–5 · Sat 9–1');
  });

  it('says when there are no hours', () => {
    expect(scheduleSummary([])).toBe('No weekly hours set');
  });
});
