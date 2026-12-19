// The confirm form: what it is pre-filled with, how the charge date follows
// the trial length, and how its values become a Trial. Kept here, away from
// the DOM, so the rules are unit-tested.
import { addDuration, isIsoDate } from './dates';
import type { Candidate } from './detect';
import { parseAmount } from './parse';
import { isHttpUrl } from './site';
import type { Duration, IsoDate, Period, Price, Trial, Unit } from './types';

/** What the popup knows about the page before the user edits anything. */
export interface Draft {
  service: string;
  site: string;
  manageUrl: string;
  /** Ranked offers found on the page; may be empty. */
  candidates: Candidate[];
}

export interface FormValues {
  service: string;
  durationCount: string;
  durationUnit: Unit;
  startDate: IsoDate;
  chargeDate: IsoDate;
  /** The user typed a charge date, so changing the length no longer overwrites it. */
  chargeDateEdited: boolean;
  priceAmount: string;
  currency: string;
  period: Period | '';
  manageUrl: string;
}

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'INR', 'SEK', 'NOK', 'DKK', 'PLN', 'BRL', 'MXN', 'SGD', 'HKD'];

function amountText(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export function formDuration(v: Pick<FormValues, 'durationCount' | 'durationUnit'>): Duration | null {
  if (!/^\d{1,3}$/.test(v.durationCount.trim())) return null;
  const count = Number(v.durationCount);
  return count >= 1 ? { count, unit: v.durationUnit } : null;
}

/** Pre-fills the form from a draft and the chosen candidate (or none). */
export function formFromDraft(draft: Pick<Draft, 'service' | 'manageUrl'>, candidate: Candidate | undefined, today: IsoDate, defaultCurrency = 'USD'): FormValues {
  const duration = candidate?.duration;
  const price = candidate?.price;
  const values: FormValues = {
    service: draft.service,
    durationCount: duration ? String(duration.count) : '',
    durationUnit: duration?.unit ?? 'day',
    startDate: today,
    chargeDate: duration ? addDuration(today, duration) : '',
    chargeDateEdited: false,
    priceAmount: price ? amountText(price.cents) : '',
    currency: price?.currency ?? defaultCurrency,
    period: price?.period ?? (price ? '' : 'month'),
    manageUrl: draft.manageUrl,
  };
  return values;
}

/** Keeps the charge date in step with start + length, unless the user set it by hand. */
export function withComputedCharge(v: FormValues): FormValues {
  if (v.chargeDateEdited) return v;
  const d = formDuration(v);
  if (!d || !isIsoDate(v.startDate)) return v;
  return { ...v, chargeDate: addDuration(v.startDate, d) };
}

export type FormErrors = Partial<Record<keyof FormValues, string>>;

export interface ValidForm {
  service: string;
  startDate: IsoDate;
  chargeDate: IsoDate;
  duration?: Duration;
  price?: Price;
  manageUrl: string;
}

export function validateForm(v: FormValues): { ok: true; value: ValidForm } | { ok: false; errors: FormErrors } {
  const errors: FormErrors = {};
  const service = v.service.replace(/\s+/g, ' ').trim();
  if (!service) errors.service = 'Give the trial a name.';
  else if (service.length > 80) errors.service = 'Keep the name under 80 characters.';
  if (!isIsoDate(v.startDate)) errors.startDate = 'Pick the day the trial started.';
  if (!isIsoDate(v.chargeDate)) errors.chargeDate = 'Pick the day it starts billing.';
  else if (isIsoDate(v.startDate) && v.chargeDate < v.startDate) errors.chargeDate = 'The charge date can’t be before the start date.';
  const duration = v.durationCount.trim() ? formDuration(v) : null;
  if (v.durationCount.trim() && !duration) errors.durationCount = 'Use a whole number.';
  let price: Price | undefined;
  if (v.priceAmount.trim()) {
    const cents = /^\d+(?:[.,]\d{1,2})?$|^\d{1,3}(?:[,.]\d{3})+(?:[.,]\d{1,2})?$/.test(v.priceAmount.trim()) ? parseAmount(v.priceAmount.trim()) : null;
    if (!cents || cents > 100_000_000) errors.priceAmount = 'Use a number like 9.99.';
    else {
      price = { cents, currency: CURRENCIES.includes(v.currency) ? v.currency : 'USD' };
      if (v.period) price.period = v.period;
    }
  }
  const manageUrl = v.manageUrl.trim();
  if (manageUrl && !isHttpUrl(manageUrl)) errors.manageUrl = 'Use a web address starting with https://';
  if (Object.keys(errors).length) return { ok: false, errors };
  const value: ValidForm = { service, startDate: v.startDate, chargeDate: v.chargeDate, manageUrl };
  if (duration) value.duration = duration;
  if (price) value.price = price;
  return { ok: true, value };
}

/** A new trial from a validated form. */
export function newTrial(form: ValidForm, site: string, id: string, now: number): Trial {
  const t: Trial = {
    id,
    service: form.service,
    site,
    manageUrl: form.manageUrl,
    startDate: form.startDate,
    chargeDate: form.chargeDate,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    remindersSent: [],
  };
  if (form.duration) t.duration = form.duration;
  if (form.price) t.price = form.price;
  return t;
}

/**
 * An existing trial updated from the form. Changing the charge date clears
 * the sent-reminder record so the new dates get reminders.
 */
export function editedTrial(prev: Trial, form: ValidForm, now: number): Trial {
  const t: Trial = {
    ...prev,
    service: form.service,
    manageUrl: form.manageUrl,
    startDate: form.startDate,
    chargeDate: form.chargeDate,
    updatedAt: now,
    remindersSent: form.chargeDate === prev.chargeDate ? prev.remindersSent : [],
  };
  delete t.duration;
  delete t.price;
  if (form.duration) t.duration = form.duration;
  if (form.price) t.price = form.price;
  return t;
}

/** The form for editing an existing trial. */
export function formFromTrial(t: Trial): FormValues {
  return {
    service: t.service,
    durationCount: t.duration ? String(t.duration.count) : '',
    durationUnit: t.duration?.unit ?? 'day',
    startDate: t.startDate,
    chargeDate: t.chargeDate,
    // Keep a hand-picked date unless it matches start + length.
    chargeDateEdited: !t.duration || addDuration(t.startDate, t.duration) !== t.chargeDate,
    priceAmount: t.price ? amountText(t.price.cents) : '',
    currency: t.price?.currency ?? 'USD',
    period: t.price?.period ?? (t.price ? '' : 'month'),
    manageUrl: t.manageUrl,
  };
}
