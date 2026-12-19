import { describe, expect, it } from 'vitest';
import {
  avoidedTotals,
  describeDue,
  describeTrial,
  formatDate,
  formatMoney,
  formatPrice,
  formatTotals,
  history,
  needsAttention,
  sortByUrgency,
} from '../src/core/format';
import { trial } from './helpers';

describe('money', () => {
  it('formats prices with a short period', () => {
    expect(formatPrice({ cents: 999, currency: 'USD', period: 'month' }, 'en-US')).toBe('$9.99/mo');
    expect(formatPrice({ cents: 11999, currency: 'USD', period: 'year' }, 'en-US')).toBe('$119.99/yr');
    expect(formatPrice({ cents: 499, currency: 'EUR', period: 'week' }, 'en-US')).toBe('€4.99/wk');
    expect(formatPrice({ cents: 2000, currency: 'GBP' }, 'en-US')).toBe('£20');
  });

  it('survives an unknown currency code', () => {
    expect(formatMoney(500, 'ZZZ', 'en-US')).toMatch(/5/);
    expect(formatMoney(500, 'not a code', 'en-US')).toBe('5.00 not a code');
  });
});

describe('describeDue', () => {
  const today = '2026-12-19';
  it.each([
    ['2026-12-19', 'Bills today', 'urgent'],
    ['2026-12-20', 'Bills tomorrow', 'urgent'],
    ['2026-12-22', 'Bills in 3 days', 'soon'],
    ['2026-12-26', 'Bills in 7 days', 'later'],
    ['2026-12-18', 'Billed yesterday?', 'overdue'],
    ['2026-12-15', 'Billed 4 days ago?', 'overdue'],
  ])('%s -> %s', (date, text, tone) => {
    expect(describeDue(date, today)).toMatchObject({ text, tone });
  });
});

describe('formatDate', () => {
  it('adds the year only when it differs', () => {
    expect(formatDate('2026-12-26', '2026-12-19', 'en-US')).toBe('Sat, Dec 26');
    expect(formatDate('2027-01-02', '2026-12-19', 'en-US')).toBe('Sat, Jan 2, 2027');
  });
});

describe('lists', () => {
  const a = trial({ service: 'B', chargeDate: '2026-12-26' });
  const b = trial({ service: 'A', chargeDate: '2026-12-21' });
  const c = trial({ service: 'C', chargeDate: '2026-12-21' });
  const done = trial({ status: 'cancelled', resolvedAt: 2 });
  const kept = trial({ status: 'kept', resolvedAt: 3 });

  it('sorts active trials by charge date, then name', () => {
    expect(sortByUrgency([a, done, c, b]).map((t) => t.service)).toEqual(['A', 'C', 'B']);
  });

  it('lists history newest first', () => {
    expect(history([a, done, kept]).map((t) => t.status)).toEqual(['kept', 'cancelled']);
  });

  it('counts trials needing attention (within 3 days or overdue)', () => {
    expect(needsAttention([a, b, c, done, trial({ chargeDate: '2026-12-01' })], '2026-12-19')).toBe(3);
  });
});

describe('avoided totals', () => {
  it('sums one period per cancelled trial, per currency, skipping unpriced and kept', () => {
    const totals = avoidedTotals([
      trial({ status: 'cancelled', price: { cents: 999, currency: 'USD', period: 'month' } }),
      trial({ status: 'cancelled', price: { cents: 11999, currency: 'USD', period: 'year' } }),
      trial({ status: 'cancelled', price: { cents: 499, currency: 'EUR', period: 'month' } }),
      trial({ status: 'cancelled', price: undefined }),
      trial({ status: 'kept', price: { cents: 5000, currency: 'USD' } }),
      trial({ status: 'active' }),
    ]);
    expect(Object.fromEntries(totals)).toEqual({ USD: 12998, EUR: 499 });
    expect(formatTotals(totals, 'en-US')).toBe('$129.98 + €4.99');
  });
});

describe('describeTrial', () => {
  it('reads naturally', () => expect(describeTrial({ count: 7, unit: 'day' })).toBe('7-day free trial'));
});
