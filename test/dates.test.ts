import { describe, expect, it } from 'vitest';
import {
  addDays,
  addDuration,
  addMonths,
  daysBetween,
  daysInMonth,
  endOfDay,
  isIsoDate,
  localIsoDate,
  localTimeOn,
  parseIsoDate,
  reminderTime,
} from '../src/core/dates';

const HOUR = 3_600_000;

describe('time zone used by these tests', () => {
  it('is America/New_York (set in vitest.config.ts)', () => {
    // EST is UTC-5 in January, EDT is UTC-4 in July.
    expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(300);
    expect(new Date(2026, 6, 15).getTimezoneOffset()).toBe(240);
  });
});

describe('parseIsoDate / isIsoDate', () => {
  it('accepts real calendar dates only', () => {
    expect(parseIsoDate('2026-12-19')).toEqual({ y: 2026, m: 12, d: 19 });
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('2026-04-31')).toBe(false);
    expect(isIsoDate('2026-1-5')).toBe(false);
    expect(isIsoDate('20261219')).toBe(false);
    expect(isIsoDate(20261219)).toBe(false);
  });

  it('knows leap years', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
  });
});

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-19', 7)).toBe('2026-12-26');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2026-02-25', 7)).toBe('2026-03-04');
    expect(addDays('2028-02-25', 7)).toBe('2028-03-03');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('is not shifted by daylight saving (US: Mar 8 and Nov 1, 2026)', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-01', 14)).toBe('2026-03-15');
    expect(addDays('2026-10-25', 14)).toBe('2026-11-08');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
  });
});

describe('addMonths', () => {
  it('uses calendar months', () => {
    expect(addMonths('2026-12-19', 1)).toBe('2027-01-19');
    expect(addMonths('2026-01-15', 3)).toBe('2026-04-15');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });

  it('clamps to the last day of shorter months', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-30');
    expect(addMonths('2026-08-31', 1)).toBe('2026-09-30');
    expect(addMonths('2026-05-31', 1)).toBe('2026-06-30');
  });

  it('does not carry the clamp into later months', () => {
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
  });

  it('handles negative months', () => {
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-10', -1)).toBe('2025-12-10');
  });
});

describe('addDuration (charge date = start + trial length)', () => {
  it.each([
    ['2026-12-19', { count: 7, unit: 'day' }, '2026-12-26'],
    ['2026-12-19', { count: 14, unit: 'day' }, '2027-01-02'],
    ['2026-12-19', { count: 2, unit: 'week' }, '2027-01-02'],
    ['2026-12-19', { count: 1, unit: 'month' }, '2027-01-19'],
    ['2026-01-31', { count: 1, unit: 'month' }, '2026-02-28'],
    ['2026-12-31', { count: 3, unit: 'month' }, '2027-03-31'],
    ['2026-11-30', { count: 3, unit: 'month' }, '2027-02-28'],
    ['2028-02-29', { count: 1, unit: 'year' }, '2029-02-28'],
    ['2026-03-05', { count: 30, unit: 'day' }, '2026-04-04'],
  ] as const)('%s + %o = %s', (start, dur, expected) => {
    expect(addDuration(start, dur)).toBe(expected);
  });
});

describe('daysBetween', () => {
  it('counts whole days, across DST', () => {
    expect(daysBetween('2026-12-19', '2026-12-26')).toBe(7);
    expect(daysBetween('2026-12-26', '2026-12-19')).toBe(-7);
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2);
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
  });
});

describe('local times', () => {
  it('localIsoDate uses the local calendar day', () => {
    // 03:30 UTC on Dec 20 is still Dec 19 in New York.
    expect(localIsoDate(new Date(Date.UTC(2026, 11, 20, 3, 30)))).toBe('2026-12-19');
  });

  it('keeps 9:00 local across the spring-forward change', () => {
    // Trial starts Mar 1 2026, 7 days, charge Mar 8 (the day clocks go forward).
    const charge = addDuration('2026-03-01', { count: 7, unit: 'day' });
    expect(charge).toBe('2026-03-08');
    const dayBefore = reminderTime(charge, 1, 9);
    const morningOf = reminderTime(charge, 0, 9);
    expect(new Date(dayBefore).toISOString()).toBe('2026-03-07T14:00:00.000Z'); // 9:00 EST
    expect(new Date(morningOf).toISOString()).toBe('2026-03-08T13:00:00.000Z'); // 9:00 EDT
    expect(morningOf - dayBefore).toBe(23 * HOUR);
  });

  it('keeps 9:00 local across the fall-back change', () => {
    const dayBefore = reminderTime('2026-11-01', 1, 9);
    const morningOf = reminderTime('2026-11-01', 0, 9);
    expect(new Date(dayBefore).toISOString()).toBe('2026-10-31T13:00:00.000Z'); // EDT
    expect(new Date(morningOf).toISOString()).toBe('2026-11-01T14:00:00.000Z'); // EST
    expect(morningOf - dayBefore).toBe(25 * HOUR);
  });

  it('moves a time in the spring-forward gap forward instead of failing', () => {
    expect(new Date(localTimeOn('2026-03-08', 2, 30)).getHours()).toBe(3);
  });

  it('endOfDay is local midnight after the date', () => {
    expect(new Date(endOfDay('2026-12-26')).toISOString()).toBe('2026-12-27T05:00:00.000Z');
    // Nov 1 2026 is 25 hours long in New York.
    expect(endOfDay('2026-11-01') - localTimeOn('2026-11-01', 0)).toBe(25 * HOUR);
  });

  it('throws on an invalid date rather than computing garbage', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
  });
});
