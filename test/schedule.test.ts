import { describe, expect, it } from 'vitest';
import { localTimeOn } from '../src/core/dates';
import { alarmName, notificationText, parseAlarmName, planReminders, remindersFor } from '../src/core/schedule';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Settings } from '../src/core/types';
import { trial } from './helpers';

// Tests run in America/New_York (vitest.config.ts).
const at = (date: string, hour: number, minute = 0) => localTimeOn(date, hour, minute);
const settings: Settings = { ...DEFAULT_SETTINGS }; // 2, 1, 0 days before at 9:00

describe('remindersFor', () => {
  it('schedules 2 days before, 1 day before and the morning of, at 9:00 local', () => {
    const t = trial({ startDate: '2026-12-19', chargeDate: '2026-12-26' });
    expect(remindersFor(t, settings)).toEqual([
      { leadDays: 2, when: at('2026-12-24', 9) },
      { leadDays: 1, when: at('2026-12-25', 9) },
      { leadDays: 0, when: at('2026-12-26', 9) },
    ]);
  });

  it('uses the chosen hour and lead times, de-duplicated', () => {
    const t = trial({ startDate: '2026-12-01', chargeDate: '2026-12-26' });
    expect(remindersFor(t, { leadDays: [7, 7, 3], reminderHour: 18 }).map((r) => [r.leadDays, new Date(r.when).getHours()])).toEqual([
      [7, 18],
      [3, 18],
    ]);
  });

  it('drops lead times that fall before the trial started', () => {
    const t = trial({ startDate: '2026-12-19', chargeDate: '2026-12-20' });
    expect(remindersFor(t, settings).map((r) => r.leadDays)).toEqual([1, 0]);
  });

  it('keeps wall-clock 9:00 across the spring-forward change', () => {
    const t = trial({ startDate: '2026-03-01', chargeDate: '2026-03-08' });
    const [two, one, zero] = remindersFor(t, settings);
    expect(new Date(two!.when).toISOString()).toBe('2026-03-06T14:00:00.000Z');
    expect(new Date(one!.when).toISOString()).toBe('2026-03-07T14:00:00.000Z');
    expect(new Date(zero!.when).toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });
});

describe('planReminders', () => {
  const created = at('2026-12-19', 12);
  const base = trial({ startDate: '2026-12-19', chargeDate: '2026-12-26', createdAt: created, updatedAt: created });

  it('puts future reminders in upcoming', () => {
    const p = planReminders(base, settings, at('2026-12-20', 8));
    expect(p.upcoming.map((r) => r.leadDays)).toEqual([2, 1, 0]);
    expect(p.missed).toEqual([]);
  });

  it('reports reminders that passed while Chrome was closed, before the charge day ends', () => {
    // Chrome was closed from the 23rd until 10:00 on the 25th.
    const p = planReminders(base, settings, at('2026-12-25', 10));
    expect(p.missed.map((r) => r.leadDays)).toEqual([2, 1]);
    expect(p.upcoming.map((r) => r.leadDays)).toEqual([0]);
  });

  it('skips reminders already sent', () => {
    const p = planReminders({ ...base, remindersSent: [2] }, settings, at('2026-12-25', 10));
    expect(p.missed.map((r) => r.leadDays)).toEqual([1]);
  });

  it('stops catching up once the charge day is over', () => {
    expect(planReminders(base, settings, at('2026-12-26', 23, 59)).missed.map((r) => r.leadDays)).toEqual([2, 1, 0]);
    expect(planReminders(base, settings, at('2026-12-27', 0, 1))).toEqual({ upcoming: [], missed: [] });
  });

  it('does not call reminders "missed" if they were due before the trial was saved', () => {
    // Saved on the 25th at noon for a trial billing on the 26th.
    const late = { ...base, createdAt: at('2026-12-25', 12), updatedAt: at('2026-12-25', 12) };
    const p = planReminders(late, settings, at('2026-12-25', 12, 1));
    expect(p.missed).toEqual([]);
    expect(p.upcoming.map((r) => r.leadDays)).toEqual([0]);
  });

  it('does not call reminders "missed" if they were due before the lead times changed', () => {
    const changed = { ...settings, leadDays: [3, 2, 1, 0], leadsChangedAt: at('2026-12-24', 12) };
    const p = planReminders(base, changed, at('2026-12-24', 12, 1));
    expect(p.missed).toEqual([]);
  });

  it('plans nothing for cancelled or kept trials', () => {
    expect(planReminders({ ...base, status: 'cancelled' }, settings, at('2026-12-20', 8))).toEqual({ upcoming: [], missed: [] });
    expect(planReminders({ ...base, status: 'kept' }, settings, at('2026-12-20', 8))).toEqual({ upcoming: [], missed: [] });
  });
});

describe('alarm names', () => {
  it('round-trip, including ids with dashes', () => {
    const name = alarmName('2f1c-9a', 2);
    expect(name).toBe('remind:2f1c-9a:2');
    expect(parseAlarmName(name)).toEqual({ trialId: '2f1c-9a', leadDays: 2 });
  });
  it('reject foreign or malformed names', () => {
    expect(parseAlarmName('daily')).toBeNull();
    expect(parseAlarmName('remind:abc')).toBeNull();
    expect(parseAlarmName('remind:abc:-1')).toBeNull();
    expect(parseAlarmName('remind::1')).toBeNull();
  });
});

describe('notificationText', () => {
  const t = trial({ service: 'Brindlecast', chargeDate: '2026-12-26', price: { cents: 999, currency: 'USD', period: 'month' } });
  it('says when it bills and how much', () => {
    expect(notificationText(t, '2026-12-25', false, 'en-US')).toEqual({
      title: 'Brindlecast bills tomorrow',
      message: 'Free trial ends Sat, Dec 26. Then $9.99/mo. Cancel before then if you don’t want to keep it.',
    });
    expect(notificationText(t, '2026-12-24', false, 'en-US').title).toBe('Brindlecast bills in 2 days');
    expect(notificationText(t, '2026-12-26', false, 'en-US').title).toBe('Brindlecast bills today');
  });
  it('says when a reminder was missed', () => {
    expect(notificationText(t, '2026-12-26', true, 'en-US').message).toMatch(/^Reminder missed while Chrome was closed\. /);
  });
  it('leaves the price out when unknown', () => {
    expect(notificationText({ ...t, price: undefined }, '2026-12-25', false, 'en-US').message).not.toContain('Then');
  });
});
