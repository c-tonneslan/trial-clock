import { describe, expect, it } from 'vitest';
import { alarmTrigger, buildCalendar, escapeText, foldLine, icsDate, icsFileName, icsUtc, trialEvent } from '../src/core/ics';
import { trial } from './helpers';

const bytes = (s: string) => new TextEncoder().encode(s).length;
const BS = '\\'; // one backslash, spelled out so the expectations are unambiguous

describe('escapeText (RFC 5545 3.3.11)', () => {
  it('escapes backslash, semicolon, comma and newlines', () => {
    expect(escapeText(`a${BS}b;c,d\ne\r\nf`)).toBe(`a${BS}${BS}b${BS};c${BS},d${BS}ne${BS}nf`);
  });
  it('escapes the backslash first so escapes are not doubled', () => {
    expect(escapeText(';')).toBe(`${BS};`);
    expect(escapeText(`${BS};`)).toBe(`${BS}${BS}${BS};`);
  });
  it('leaves colons and quotes alone', () => {
    expect(escapeText('Then: "$9.99"')).toBe('Then: "$9.99"');
  });
});

describe('foldLine (RFC 5545 3.1)', () => {
  it('leaves lines of 75 octets alone', () => {
    const line = 'X'.repeat(75);
    expect(foldLine(line)).toBe(line);
  });

  it('folds at 75 octets with CRLF + space, and unfolds back to the original', () => {
    const line = `DESCRIPTION:${'abcdefghij'.repeat(20)}`;
    const folded = foldLine(line);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[0]).toHaveLength(75);
    expect(parts.every((p) => bytes(p) <= 75)).toBe(true);
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });

  it('counts UTF-8 bytes and never splits a multi-byte character', () => {
    const line = `SUMMARY:${'€'.repeat(40)}`; // 8 + 120 bytes
    const folded = foldLine(line);
    const parts = folded.split('\r\n');
    expect(parts.every((p) => bytes(p) <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    // 8 ASCII bytes + 22 euro signs (66 bytes) = 74; a 23rd would make 77.
    expect(parts[0]).toBe(`SUMMARY:${'€'.repeat(22)}`);
  });

  it('handles astral characters (surrogate pairs) as one unit', () => {
    const line = `SUMMARY:${'\u{1D11E}'.repeat(30)}`;
    const folded = foldLine(line);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    expect(folded.split('\r\n').every((p) => bytes(p) <= 75)).toBe(true);
    // No lone surrogate at either end of a physical line.
    for (const part of folded.split('\r\n')) expect(part).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  });
});

describe('values', () => {
  it('formats DATE and UTC DATE-TIME values', () => {
    expect(icsDate('2026-12-26')).toBe('20261226');
    expect(icsUtc(Date.UTC(2026, 11, 19, 15, 4, 5, 678))).toBe('20261219T150405Z');
  });

  it.each([
    [2, 9, '-P1DT15H'],
    [1, 9, '-PT15H'],
    [0, 9, 'PT9H'],
    [7, 9, '-P6DT15H'],
    [1, 0, '-P1D'],
    [0, 0, 'PT0S'],
    [3, 18, '-P2DT6H'],
  ])('alarm %i days before at %i:00 -> %s', (lead, hour, trigger) => {
    expect(alarmTrigger(lead, hour)).toBe(trigger);
  });

  it('makes a safe file name', () => {
    expect(icsFileName('Brindlecast Plus')).toBe('brindlecast-plus-trial.ics');
    expect(icsFileName('Café / Crème')).toBe('cafe-creme-trial.ics');
    expect(icsFileName('***')).toBe('free-trial.ics');
  });
});

describe('buildCalendar', () => {
  const t = trial({
    id: 'abc-123',
    service: 'Brindlecast, Plus; "Pro"',
    chargeDate: '2026-12-31',
    manageUrl: 'https://brindlecast.test/account?tab=billing,plan',
    price: { cents: 999, currency: 'USD', period: 'month' },
  });
  const ics = buildCalendar([trialEvent(t, { leadDays: [0, 2, 1], reminderHour: 9 })], Date.UTC(2026, 11, 19, 15), '0.1.0');
  const lines = ics.replace(/\r\n /g, '').split('\r\n');
  const escapedName = `Brindlecast${BS}, Plus${BS}; "Pro"`;

  it('uses CRLF everywhere and ends with one', () => {
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('has the required calendar and event properties', () => {
    expect(lines.slice(0, 5)).toEqual(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trial Clock//Trial Clock 0.1.0//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']);
    expect(lines).toContain('UID:abc-123@trial-clock');
    expect(lines).toContain('DTSTAMP:20261219T150000Z');
    expect(lines.at(-2)).toBe('END:VCALENDAR');
  });

  it('is an all-day event on the charge date (floating DATE, end exclusive, across a year end)', () => {
    expect(lines).toContain('DTSTART;VALUE=DATE:20261231');
    expect(lines).toContain('DTEND;VALUE=DATE:20270101');
    expect(lines).toContain('TRANSP:TRANSPARENT');
    expect(ics).not.toMatch(/DTSTART[^\r]*Z/);
  });

  it('escapes the summary and description but not the URL', () => {
    expect(lines).toContain(`SUMMARY:${escapedName} free trial ends (then $9.99/mo)`);
    const desc = lines.find((l) => l.startsWith('DESCRIPTION:Your free trial'))!;
    expect(desc).toContain(`${BS}nManage or cancel: https://brindlecast.test/account?tab=billing${BS},plan`);
    expect(lines).toContain('URL:https://brindlecast.test/account?tab=billing,plan');
  });

  it('adds one VALARM per lead time, earliest first', () => {
    const triggers = lines.filter((l) => l.startsWith('TRIGGER:'));
    expect(triggers).toEqual(['TRIGGER:-P1DT15H', 'TRIGGER:-PT15H', 'TRIGGER:PT9H']);
    expect(lines.filter((l) => l === 'BEGIN:VALARM')).toHaveLength(3);
    expect(lines.filter((l) => l === 'ACTION:DISPLAY')).toHaveLength(3);
    expect(lines).toContain(`DESCRIPTION:${escapedName} bills in 2 days: $9.99/mo`);
    expect(lines).toContain(`DESCRIPTION:${escapedName} bills today: $9.99/mo`);
  });

  it('keeps every physical line within 75 octets', () => {
    expect(ics.split('\r\n').every((l) => bytes(l) <= 75)).toBe(true);
  });

  it('omits the price and URL when there are none', () => {
    const bare = buildCalendar([trialEvent(trial({ service: 'X', price: undefined, manageUrl: '' }), { leadDays: [1], reminderHour: 9 })], 0, '0.1.0');
    expect(bare).toContain('SUMMARY:X free trial ends\r\n');
    expect(bare).not.toContain('URL:');
  });
});
