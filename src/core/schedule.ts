// When each reminder fires, which ones were missed while Chrome was closed,
// and what the notification says. Pure functions; the service worker turns
// the plan into chrome.alarms and chrome.notifications.
import { daysBetween, endOfDay, reminderTime } from './dates';
import { formatDate, formatPrice } from './format';
import type { IsoDate, Settings, Trial } from './types';

export interface Reminder {
  leadDays: number;
  /** Epoch ms. */
  when: number;
}

/**
 * Every reminder for a trial under the current settings, soonest first.
 * Lead times that would land before the trial started are dropped (a
 * 1-day trial gets no "2 days before" reminder).
 */
export function remindersFor(trial: Trial, settings: Pick<Settings, 'leadDays' | 'reminderHour'>): Reminder[] {
  const span = daysBetween(trial.startDate, trial.chargeDate);
  return [...new Set(settings.leadDays)]
    .filter((lead) => lead >= 0 && lead <= span)
    .map((lead) => ({ leadDays: lead, when: reminderTime(trial.chargeDate, lead, settings.reminderHour) }))
    .sort((a, b) => a.when - b.when);
}

export interface Plan {
  /** Reminders still to come: one chrome.alarm each. */
  upcoming: Reminder[];
  /**
   * Reminders whose time passed without firing (Chrome was closed, or the
   * alarm was lost) while the charge date hasn't ended yet. Only counts
   * reminders scheduled after the trial was last edited and after the lead
   * times last changed, so saving a trial or changing settings never
   * produces a burst of "missed" notifications.
   */
  missed: Reminder[];
}

export function planReminders(trial: Trial, settings: Settings, now: number): Plan {
  const plan: Plan = { upcoming: [], missed: [] };
  if (trial.status !== 'active') return plan;
  const since = Math.max(trial.updatedAt, settings.leadsChangedAt);
  const chargeOver = endOfDay(trial.chargeDate);
  for (const r of remindersFor(trial, settings)) {
    if (trial.remindersSent.includes(r.leadDays)) continue;
    if (r.when > now) plan.upcoming.push(r);
    else if (now < chargeOver && r.when >= since) plan.missed.push(r);
  }
  return plan;
}

const ALARM_PREFIX = 'remind:';

export function alarmName(trialId: string, leadDays: number): string {
  return `${ALARM_PREFIX}${trialId}:${leadDays}`;
}

export function parseAlarmName(name: string): { trialId: string; leadDays: number } | null {
  if (!name.startsWith(ALARM_PREFIX)) return null;
  const rest = name.slice(ALARM_PREFIX.length);
  const i = rest.lastIndexOf(':');
  if (i <= 0) return null;
  const leadDays = Number(rest.slice(i + 1));
  if (!Number.isInteger(leadDays) || leadDays < 0) return null;
  return { trialId: rest.slice(0, i), leadDays };
}

export function isReminderAlarm(name: string): boolean {
  return name.startsWith(ALARM_PREFIX);
}

export interface NotificationText {
  title: string;
  message: string;
}

/**
 * What a reminder says. `today` is the local date when it is shown, which
 * may be later than planned if Chrome was closed.
 */
export function notificationText(trial: Trial, today: IsoDate, missed: boolean, locale?: string): NotificationText {
  const days = daysBetween(today, trial.chargeDate);
  const when = days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  const price = trial.price ? ` Then ${formatPrice(trial.price, locale)}.` : '';
  const date = formatDate(trial.chargeDate, today, locale);
  return {
    title: `${trial.service} bills ${when}`,
    message: `${missed ? 'Reminder missed while Chrome was closed. ' : ''}Free trial ends ${date}.${price} Cancel before then if you don’t want to keep it.`,
  };
}
