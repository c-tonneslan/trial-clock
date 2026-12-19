// Display helpers shared by the popup, the on-page prompt and notifications.
import { addDays, daysBetween, parseIsoDate } from './dates';
import type { Duration, IsoDate, Period, Price, Trial } from './types';

export function formatMoney(cents: number, currency: string, locale?: string): string {
  try {
    const fmt = new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2 });
    return fmt.format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

const PERIOD_SHORT: Record<Period, string> = { week: 'wk', month: 'mo', quarter: 'qtr', year: 'yr' };

/** "$9.99/mo", "€119.99/yr", "£5" */
export function formatPrice(p: Price, locale?: string): string {
  const money = formatMoney(p.cents, p.currency, locale);
  return p.period ? `${money}/${PERIOD_SHORT[p.period]}` : money;
}

export function formatDuration(d: Duration): string {
  return `${d.count}-${d.unit}`;
}

/** "7-day free trial", "1-month free trial" */
export function describeTrial(d: Duration): string {
  return `${formatDuration(d)} free trial`;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "Fri, Dec 26" (adds the year when it isn't `today`'s year). */
export function formatDate(iso: IsoDate, today: IsoDate, locale?: string): string {
  const p = parseIsoDate(iso);
  if (!p) return iso;
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).toLocaleDateString(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export type Tone = 'overdue' | 'urgent' | 'soon' | 'later';

export interface Due {
  days: number;
  text: string;
  tone: Tone;
}

/** "Bills today", "Bills tomorrow", "Bills in 3 days", "Billed 2 days ago?" */
export function describeDue(chargeDate: IsoDate, today: IsoDate): Due {
  const days = daysBetween(today, chargeDate);
  if (days < 0) {
    const ago = -days;
    return { days, tone: 'overdue', text: ago === 1 ? 'Billed yesterday?' : `Billed ${ago} days ago?` };
  }
  if (days === 0) return { days, tone: 'urgent', text: 'Bills today' };
  if (days === 1) return { days, tone: 'urgent', text: 'Bills tomorrow' };
  return { days, tone: days <= 3 ? 'soon' : 'later', text: `Bills in ${days} days` };
}

/** Active trials, soonest charge first. Ties broken by name so the order is stable. */
export function sortByUrgency(trials: Trial[]): Trial[] {
  return trials
    .filter((t) => t.status === 'active')
    .sort((a, b) => a.chargeDate.localeCompare(b.chargeDate) || a.service.localeCompare(b.service));
}

/** Resolved trials, most recently resolved first. */
export function history(trials: Trial[]): Trial[] {
  return trials
    .filter((t) => t.status !== 'active')
    .sort((a, b) => (b.resolvedAt ?? b.updatedAt) - (a.resolvedAt ?? a.updatedAt));
}

/**
 * Estimated money not charged: one billing period's price for every trial
 * marked cancelled, summed per currency (no exchange rates). Trials with no
 * price don't count.
 */
export function avoidedTotals(trials: Trial[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const t of trials) {
    if (t.status !== 'cancelled' || !t.price) continue;
    totals.set(t.price.currency, (totals.get(t.price.currency) ?? 0) + t.price.cents);
  }
  return totals;
}

export function formatTotals(totals: Map<string, number>, locale?: string): string {
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([cur, cents]) => formatMoney(cents, cur, locale))
    .join(' + ');
}

/** Trials that need attention now: billing within 3 days, or past the charge date and unresolved. */
export function needsAttention(trials: Trial[], today: IsoDate): number {
  return trials.filter((t) => t.status === 'active' && t.chargeDate <= addDays(today, 3)).length;
}
