// Calendar-date arithmetic on `YYYY-MM-DD` strings.
//
// Day and month math is done on UTC dates (Date.UTC), where every day is 24h
// long, so daylight-saving changes can't shift a date. Only reminderTime()
// touches the local time zone, and it does so by asking for a wall-clock time
// on a given day, which is what the user means by "9:00 two days before".
import type { Duration, IsoDate } from './types';

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export interface Ymd {
  y: number;
  m: number; // 1-12
  d: number;
}

export function parseIsoDate(s: string): Ymd | null {
  const m = ISO_RE.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return { y, m: mo, d };
}

export function isIsoDate(s: unknown): s is IsoDate {
  return typeof s === 'string' && parseIsoDate(s) !== null;
}

function mustParse(s: IsoDate): Ymd {
  const p = parseIsoDate(s);
  if (!p) throw new RangeError(`Not a calendar date: ${s}`);
  return p;
}

export function formatIsoDate({ y, m, d }: Ymd): IsoDate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
}

/** The local calendar date of an instant. */
export function localIsoDate(now: Date = new Date()): IsoDate {
  return formatIsoDate({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
}

function toUtcMs(s: IsoDate): number {
  const { y, m, d } = mustParse(s);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): IsoDate {
  const dt = new Date(ms);
  return formatIsoDate({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

export function addDays(s: IsoDate, n: number): IsoDate {
  return fromUtcMs(toUtcMs(s) + n * DAY_MS);
}

/**
 * Calendar months, clamped to the end of the month: Jan 31 + 1 month is Feb 28
 * (29 in a leap year), Mar 31 + 1 month is Apr 30. This is how most billing
 * systems pick the next charge day when the start day doesn't exist.
 */
export function addMonths(s: IsoDate, n: number): IsoDate {
  const { y, m, d } = mustParse(s);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return formatIsoDate({ y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) });
}

export function addDuration(s: IsoDate, dur: Duration): IsoDate {
  switch (dur.unit) {
    case 'day':
      return addDays(s, dur.count);
    case 'week':
      return addDays(s, dur.count * 7);
    case 'month':
      return addMonths(s, dur.count);
    case 'year':
      return addMonths(s, dur.count * 12);
  }
}

/** Whole days from `a` to `b` (negative when b is earlier). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS);
}

/**
 * The instant at `hour`:`minute` local time on `date`. Built from local
 * components, so 9:00 stays 9:00 across a DST change. If the time falls in a
 * spring-forward gap the browser moves it forward by the gap (2:30 -> 3:30).
 */
export function localTimeOn(date: IsoDate, hour: number, minute = 0): number {
  const { y, m, d } = mustParse(date);
  return new Date(y, m - 1, d, hour, minute, 0, 0).getTime();
}

/** When the reminder `leadDays` before `chargeDate` should fire. */
export function reminderTime(chargeDate: IsoDate, leadDays: number, hour: number): number {
  return localTimeOn(addDays(chargeDate, -leadDays), hour);
}

/** Local midnight at the end of `date`, i.e. the first instant of the next day. */
export function endOfDay(date: IsoDate): number {
  return localTimeOn(addDays(date, 1), 0);
}
