/**
 * Date helpers. Three kinds of value travel over GraphQL, all as strings:
 * - DateTime: an instant in UTC (ISO 8601).
 * - LocalDate: YYYY-MM-DD in the clinic time zone.
 * - LocalTime: HH:mm in the clinic time zone.
 * Everything shown to staff is in the clinic time zone, whatever the browser's zone is.
 */

export const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
export type WeekdayCode = (typeof WEEKDAYS)[number];

export const WEEKDAY_NAMES: Record<WeekdayCode, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A LocalDate as a Date at UTC midnight, for calendar arithmetic only. */
function asUtcMidnight(localDate: string): Date {
  const m = LOCAL_DATE.exec(localDate);
  if (!m) throw new Error(`Not a LocalDate: ${localDate}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function toLocalDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isValidLocalDate(value: string): boolean {
  const m = LOCAL_DATE.exec(value);
  if (!m) return false;
  const d = asUtcMidnight(value);
  return toLocalDate(d) === value;
}

export function addDays(localDate: string, days: number): string {
  const d = asUtcMidnight(localDate);
  d.setUTCDate(d.getUTCDate() + days);
  return toLocalDate(d);
}

export function weekdayOf(localDate: string): WeekdayCode {
  const js = asUtcMidnight(localDate).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7]!;
}

/** Calendar parts of an instant in a time zone. */
function zonedParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** Today's LocalDate in the given time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const p = zonedParts(now, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** The LocalDate an instant falls on in the given time zone. */
export function localDateOf(isoInstant: string, timeZone: string): string {
  return todayIn(timeZone, new Date(isoInstant));
}

/** Converts a wall-clock date and time in a time zone to a UTC ISO instant. */
export function zonedToUtc(localDate: string, localTime: string, timeZone: string): string {
  const d = asUtcMidnight(localDate);
  const [h, m] = localTime.split(':').map(Number);
  const wall = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h ?? 0, m ?? 0);
  // Offset of the zone at a given instant, in ms.
  const offsetAt = (t: number) => {
    const p = zonedParts(new Date(t), timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  };
  let guess = wall - offsetAt(wall);
  guess = wall - offsetAt(guess); // second pass settles DST edges
  return new Date(guess).toISOString();
}

/** "14 Mar 1988" for a LocalDate. */
export function formatLocalDate(localDate: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    asUtcMidnight(localDate),
  );
}

/** "Mon, 21 Dec 2026" for a LocalDate. */
export function formatLocalDateLong(localDate: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(asUtcMidnight(localDate));
}

/** Parts for a date strip cell: { dow: "MON", num: "21", mon: "Dec" }. */
export function dateStripParts(localDate: string) {
  const d = asUtcMidnight(localDate);
  return {
    dow: new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(d).toUpperCase(),
    num: String(d.getUTCDate()),
    mon: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(d),
  };
}

/** "Mon, 21 Dec 2026" for an instant, in the clinic time zone. */
export function formatDate(isoInstant: string, timeZone: string): string {
  return formatLocalDateLong(localDateOf(isoInstant, timeZone));
}

/** "10:00 AM" for an instant, in the clinic time zone. */
export function formatTime12(isoInstant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone }).format(
    new Date(isoInstant),
  );
}

/** "09:30" for an instant, in the clinic time zone. Used on slot chips. */
export function formatTime24(isoInstant: string, timeZone: string): string {
  const p = zonedParts(new Date(isoInstant), timeZone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** "9:00 AM" style for a LocalTime (HH:mm). */
export function formatLocalTime12(localTime: string): string {
  const [h = 0, m = 0] = localTime.split(':').map(Number);
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** "19 Dec, 10:42 PM" for an instant, in the clinic time zone. */
export function formatStamp(isoInstant: string, timeZone: string): string {
  const d = new Date(isoInstant);
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone }).format(d);
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(d);
  return `${date}, ${time}`;
}

/** Minutes since midnight for a LocalTime. */
export function minutesOf(localTime: string): number {
  const [h = 0, m = 0] = localTime.split(':').map(Number);
  return h * 60 + m;
}

export function timeFromMinutes(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Short abbreviation for the clinic zone, e.g. "IST" for Asia/Kolkata. */
export function zoneAbbreviation(timeZone: string): string {
  if (timeZone === 'Asia/Kolkata') return 'IST';
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
    .formatToParts(new Date())
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? timeZone;
}
