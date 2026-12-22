import type { ScheduleBlock } from '@clinic/contracts';
import { WEEKDAYS, type WeekdayCode } from './dates';

const SHORT: Record<WeekdayCode, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };

function hour(t: string): string {
  const [h = 0, m = 0] = t.split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}` : String(h12);
}

/** "Mon–Fri 9–1, 2–5 · Sat 9–1". Consecutive days with the same hours are grouped. */
export function scheduleSummary(blocks: ScheduleBlock[]): string {
  const byDay = WEEKDAYS.map((day) =>
    blocks
      .filter((b) => b.day === day)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((b) => `${hour(b.start)}–${hour(b.end)}`)
      .join(', '),
  );
  const groups: { from: number; to: number; hours: string }[] = [];
  byDay.forEach((hours, i) => {
    if (!hours) return;
    const last = groups[groups.length - 1];
    if (last && last.to === i - 1 && last.hours === hours) last.to = i;
    else groups.push({ from: i, to: i, hours });
  });
  if (groups.length === 0) return 'No weekly hours set';
  return groups
    .map((g) => {
      const days = g.from === g.to ? SHORT[WEEKDAYS[g.from]!] : `${SHORT[WEEKDAYS[g.from]!]}–${SHORT[WEEKDAYS[g.to]!]}`;
      return `${days} ${g.hours}`;
    })
    .join(' · ');
}
