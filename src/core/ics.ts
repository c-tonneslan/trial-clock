// iCalendar (RFC 5545) export: one all-day event on the charge date with a
// VALARM per reminder lead time. The calendar app then reminds you even when
// Chrome isn't running, which chrome.alarms can't.
import { addDays } from './dates';
import { formatPrice } from './format';
import type { IsoDate, Settings, Trial } from './types';

const CRLF = '\r\n';

/** RFC 5545 3.3.11: backslash, semicolon and comma are escaped; newlines become \n. */
export function escapeText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

const encoder = new TextEncoder();

/**
 * RFC 5545 3.1: lines longer than 75 octets are folded by inserting CRLF
 * followed by a single space. Counts UTF-8 bytes and never splits a
 * multi-byte character.
 */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) {
      out.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join(CRLF);
}

/** DATE value: 20261226 */
export function icsDate(d: IsoDate): string {
  return d.replace(/-/g, '');
}

/** UTC DATE-TIME value: 20261219T150405Z */
export function icsUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * A duration relative to the start of an all-day event (local midnight).
 * leadDays=2, hour=9 is 9:00 two days before: "-P1DT15H". leadDays=0, hour=9: "PT9H".
 */
export function alarmTrigger(leadDays: number, hour: number): string {
  const hours = -leadDays * 24 + hour;
  if (hours === 0) return 'PT0S';
  const sign = hours < 0 ? '-' : '';
  const abs = Math.abs(hours);
  const d = Math.floor(abs / 24);
  const h = abs % 24;
  return `${sign}P${d ? `${d}D` : ''}${h ? `T${h}H` : ''}`;
}

export interface IcsEvent {
  uid: string;
  summary: string;
  description: string;
  url?: string;
  date: IsoDate;
  alarms: { leadDays: number; hour: number; description: string }[];
}

export function buildCalendar(events: IcsEvent[], stampMs: number, version: string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Trial Clock//Trial Clock ${version}//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${icsUtc(stampMs)}`,
      // All-day: floating DATE values, end exclusive.
      `DTSTART;VALUE=DATE:${icsDate(e.date)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(e.date, 1))}`,
      `SUMMARY:${escapeText(e.summary)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
    );
    // URL is a URI value, not TEXT, so it is not escaped.
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push('TRANSP:TRANSPARENT');
    for (const a of e.alarms) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(a.description)}`,
        `TRIGGER:${alarmTrigger(a.leadDays, a.hour)}`,
        'END:VALARM',
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}

function whenText(lead: number): string {
  return lead === 0 ? 'today' : lead === 1 ? 'tomorrow' : `in ${lead} days`;
}

export function trialEvent(trial: Trial, settings: Pick<Settings, 'leadDays' | 'reminderHour'>): IcsEvent {
  const price = trial.price ? formatPrice(trial.price, 'en-US') : null;
  const summary = `${trial.service} free trial ends${price ? ` (then ${price})` : ''}`;
  const description = [
    `Your free trial of ${trial.service} ends today${price ? ` and it starts billing ${price}` : ''}.`,
    'Cancel before the charge if you don’t want to keep it.',
    trial.manageUrl ? `Manage or cancel: ${trial.manageUrl}` : '',
    'Added with Trial Clock.',
  ]
    .filter(Boolean)
    .join('\n');
  const event: IcsEvent = {
    uid: `${trial.id}@trial-clock`,
    summary,
    description,
    date: trial.chargeDate,
    alarms: [...new Set(settings.leadDays)]
      .sort((a, b) => b - a)
      .map((lead) => ({
        leadDays: lead,
        hour: settings.reminderHour,
        description: `${trial.service} bills ${whenText(lead)}${price ? `: ${price}` : ''}`,
      })),
  };
  if (trial.manageUrl) event.url = trial.manageUrl;
  return event;
}

/** A safe file name: "brindlecast-trial.ics" */
export function icsFileName(service: string): string {
  const slug = service
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${slug || 'free'}-trial.ics`;
}
