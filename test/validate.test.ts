import { describe, expect, it } from 'vitest';
import { parseImport, parseSettings, parseTrial } from '../src/core/validate';
import { DEFAULT_SETTINGS } from '../src/core/types';
import { trial } from './helpers';

describe('parseTrial', () => {
  it('accepts a well-formed trial unchanged', () => {
    const t = trial();
    expect(parseTrial(t)).toEqual(t);
  });

  it.each([
    ['missing id', { id: undefined }],
    ['id with odd characters', { id: '../x' }],
    ['empty service', { service: '   ' }],
    ['bad status', { status: 'paused' }],
    ['impossible date', { chargeDate: '2026-02-30' }],
    ['charge before start', { startDate: '2026-12-20', chargeDate: '2026-12-19' }],
    ['javascript: manage URL', { manageUrl: 'javascript:alert(1)' }],
    ['bad price currency', { price: { cents: 999, currency: 'usd' } }],
    ['fractional cents', { price: { cents: 9.99, currency: 'USD' } }],
    ['bad period', { price: { cents: 999, currency: 'USD', period: 'fortnight' } }],
    ['bad duration', { duration: { count: 0, unit: 'day' } }],
    ['service too long', { service: 'x'.repeat(201) }],
  ])('rejects %s', (_, over) => {
    expect(parseTrial({ ...trial(), ...over })).toBeNull();
  });

  it('allows an empty manage URL and no price or duration', () => {
    const t = { ...trial(), manageUrl: '', price: undefined, duration: undefined };
    const parsed = parseTrial(JSON.parse(JSON.stringify(t)));
    expect(parsed).not.toBeNull();
    expect(parsed!.price).toBeUndefined();
  });

  it('cleans up the sent-reminders list', () => {
    expect(parseTrial({ ...trial(), remindersSent: [1, 1, -2, 'x', 2.5, 0] })!.remindersSent).toEqual([1, 0]);
    expect(parseTrial({ ...trial(), remindersSent: undefined })!.remindersSent).toEqual([]);
  });
});

describe('parseSettings', () => {
  it('fills defaults for missing or bad values', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ leadDays: [5, 1, 'x', 1], reminderHour: 25, neverAsk: ['Brindlecast.test', 'bad host!', 3] })).toEqual({
      leadDays: [1],
      reminderHour: 9,
      neverAsk: ['brindlecast.test'],
      leadsChangedAt: 0,
    });
  });

  it('allows turning every reminder off', () => {
    expect(parseSettings({ leadDays: [] }).leadDays).toEqual([]);
  });
});

describe('parseImport', () => {
  const file = (over: object) => JSON.stringify({ format: 'trial-clock', version: 1, exportedAt: '', settings: DEFAULT_SETTINGS, trials: [], ...over });

  it('rejects files that are not a Trial Clock export', () => {
    expect(() => parseImport('not json')).toThrow(/not valid JSON/);
    expect(() => parseImport('{"trials":[]}')).toThrow(/not a Trial Clock export/);
    expect(() => parseImport(file({ version: 2 }))).toThrow(/newer version/);
    expect(() => parseImport(file({ trials: 'nope' }))).toThrow(/no trials list/);
  });

  it('keeps good entries and explains skipped ones', () => {
    const got = parseImport(file({ trials: [trial({ id: 'ok' }), { service: 'Broken', id: 'b' }, 42] }));
    expect(got.trials.map((t) => t.id)).toEqual(['ok']);
    expect(got.errors).toEqual([
      'Entry 2 (Broken) was skipped: it is missing a field or has an invalid value.',
      'Entry 3 was skipped: it is missing a field or has an invalid value.',
    ]);
  });
});
