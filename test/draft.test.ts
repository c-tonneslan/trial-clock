import { describe, expect, it } from 'vitest';
import { editedTrial, formFromDraft, formFromTrial, newTrial, validateForm, withComputedCharge } from '../src/core/draft';
import type { FormValues } from '../src/core/draft';
import type { Candidate } from '../src/core/detect';
import { trial } from './helpers';

const candidate: Candidate = {
  duration: { count: 7, unit: 'day' },
  price: { cents: 999, currency: 'USD', period: 'month' },
  phrase: '7-day free trial',
  snippet: 'Start your 7-day free trial, then $9.99/month.',
  score: 8,
  noCardRequired: false,
  blockIndex: 1,
};
const draft = { service: 'Brindlecast', manageUrl: 'https://brindlecast.test' };

describe('formFromDraft', () => {
  it('pre-fills everything from the best candidate, starting today', () => {
    expect(formFromDraft(draft, candidate, '2026-12-19')).toEqual({
      service: 'Brindlecast',
      durationCount: '7',
      durationUnit: 'day',
      startDate: '2026-12-19',
      chargeDate: '2026-12-26',
      chargeDateEdited: false,
      priceAmount: '9.99',
      currency: 'USD',
      period: 'month',
      manageUrl: 'https://brindlecast.test',
    });
  });

  it('uses calendar months for the charge date', () => {
    const v = formFromDraft(draft, { ...candidate, duration: { count: 1, unit: 'month' } }, '2027-01-31');
    expect(v.chargeDate).toBe('2027-02-28');
  });

  it('leaves length and charge date blank when nothing was found', () => {
    const v = formFromDraft(draft, undefined, '2026-12-19');
    expect(v).toMatchObject({ durationCount: '', chargeDate: '', priceAmount: '', period: 'month' });
  });

  it('writes whole amounts without decimals', () => {
    expect(formFromDraft(draft, { ...candidate, price: { cents: 1200, currency: 'EUR', period: 'month' } }, '2026-12-19').priceAmount).toBe('12');
  });
});

describe('withComputedCharge', () => {
  const v = formFromDraft(draft, candidate, '2026-12-19');
  it('follows changes to length, unit and start', () => {
    expect(withComputedCharge({ ...v, durationCount: '14' }).chargeDate).toBe('2027-01-02');
    expect(withComputedCharge({ ...v, durationUnit: 'week', durationCount: '2' }).chargeDate).toBe('2027-01-02');
    expect(withComputedCharge({ ...v, startDate: '2026-12-01' }).chargeDate).toBe('2026-12-08');
  });
  it('stops once the user picks a charge date by hand', () => {
    expect(withComputedCharge({ ...v, chargeDate: '2026-12-31', chargeDateEdited: true, durationCount: '14' }).chargeDate).toBe('2026-12-31');
  });
  it('leaves the date alone while the length is invalid', () => {
    expect(withComputedCharge({ ...v, durationCount: 'abc' }).chargeDate).toBe('2026-12-26');
  });
});

describe('validateForm', () => {
  const good: FormValues = formFromDraft(draft, candidate, '2026-12-19');

  it('produces clean values', () => {
    const r = validateForm({ ...good, service: '  Brindlecast   Plus ', priceAmount: '9,99' });
    expect(r).toEqual({
      ok: true,
      value: {
        service: 'Brindlecast Plus',
        startDate: '2026-12-19',
        chargeDate: '2026-12-26',
        duration: { count: 7, unit: 'day' },
        price: { cents: 999, currency: 'USD', period: 'month' },
        manageUrl: 'https://brindlecast.test',
      },
    });
  });

  it('allows no price, no length and no URL', () => {
    const r = validateForm({ ...good, priceAmount: '', durationCount: '', manageUrl: '' });
    expect(r.ok && r.value).toEqual({ service: 'Brindlecast', startDate: '2026-12-19', chargeDate: '2026-12-26', manageUrl: '' });
  });

  it('explains each problem', () => {
    const r = validateForm({ ...good, service: '', chargeDate: '2026-12-01', priceAmount: 'nine', manageUrl: 'javascript:alert(1)', durationCount: '1.5' });
    expect(r.ok).toBe(false);
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(['chargeDate', 'durationCount', 'manageUrl', 'priceAmount', 'service']);
  });
});

describe('trials from the form', () => {
  it('creates an active trial', () => {
    const r = validateForm(formFromDraft(draft, candidate, '2026-12-19'));
    if (!r.ok) throw new Error('invalid');
    const t = newTrial(r.value, 'brindlecast.test', 'id-1', 1000);
    expect(t).toMatchObject({ id: 'id-1', status: 'active', site: 'brindlecast.test', createdAt: 1000, updatedAt: 1000, remindersSent: [] });
  });

  it('clears sent reminders only when the charge date moves', () => {
    const prev = trial({ remindersSent: [2], chargeDate: '2026-12-26' });
    const same = validateForm(formFromTrial(prev));
    if (!same.ok) throw new Error('invalid');
    expect(editedTrial(prev, same.value, 5).remindersSent).toEqual([2]);
    const moved = validateForm({ ...formFromTrial(prev), chargeDate: '2026-12-30', chargeDateEdited: true });
    if (!moved.ok) throw new Error('invalid');
    expect(editedTrial(prev, moved.value, 5)).toMatchObject({ chargeDate: '2026-12-30', remindersSent: [], updatedAt: 5 });
  });

  it('removes the price when the user clears it', () => {
    const prev = trial();
    const r = validateForm({ ...formFromTrial(prev), priceAmount: '' });
    if (!r.ok) throw new Error('invalid');
    expect(editedTrial(prev, r.value, 5).price).toBeUndefined();
  });

  it('remembers a hand-picked charge date when editing', () => {
    expect(formFromTrial(trial({ startDate: '2026-12-19', chargeDate: '2026-12-26', duration: { count: 7, unit: 'day' } })).chargeDateEdited).toBe(false);
    expect(formFromTrial(trial({ startDate: '2026-12-19', chargeDate: '2026-12-27', duration: { count: 7, unit: 'day' } })).chargeDateEdited).toBe(true);
  });
});
