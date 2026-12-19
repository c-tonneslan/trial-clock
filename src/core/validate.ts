// Strict parsing of anything that comes from storage or an imported file.
// Storage can hold data from an older version or another device; an import
// can hold anything. Nothing reaches the UI or the scheduler unchecked.
import { isIsoDate } from './dates';
import { isHttpUrl } from './site';
import { DEFAULT_SETTINGS, LEAD_CHOICES } from './types';
import type { Duration, Period, Price, Settings, Trial, TrialStatus, Unit } from './types';

const UNITS: Unit[] = ['day', 'week', 'month', 'year'];
const PERIODS: Period[] = ['week', 'month', 'quarter', 'year'];
const STATUSES: TrialStatus[] = ['active', 'cancelled', 'kept'];
const MAX_TEXT = 200;
const MAX_URL = 2000;

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function str(x: unknown, max = MAX_TEXT): string | null {
  return typeof x === 'string' && x.length <= max ? x : null;
}

function int(x: unknown, min: number, max: number): number | null {
  return typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max ? x : null;
}

export function parseDuration(x: unknown): Duration | null {
  if (!isObject(x)) return null;
  const count = int(x.count, 1, 999);
  const unit = UNITS.includes(x.unit as Unit) ? (x.unit as Unit) : null;
  return count !== null && unit ? { count, unit } : null;
}

export function parsePrice(x: unknown): Price | null {
  if (!isObject(x)) return null;
  const cents = int(x.cents, 1, 100_000_000);
  const currency = typeof x.currency === 'string' && /^[A-Z]{3}$/.test(x.currency) ? x.currency : null;
  if (cents === null || !currency) return null;
  const price: Price = { cents, currency };
  if (x.period !== undefined) {
    if (!PERIODS.includes(x.period as Period)) return null;
    price.period = x.period as Period;
  }
  const note = str(x.note);
  if (note) price.note = note;
  return price;
}

/** A stored or imported trial, or null if any required field is missing or malformed. */
export function parseTrial(x: unknown): Trial | null {
  if (!isObject(x)) return null;
  const id = str(x.id, 100);
  const service = str(x.service);
  const site = str(x.site, 255);
  const manageUrl = str(x.manageUrl, MAX_URL);
  const status = STATUSES.includes(x.status as TrialStatus) ? (x.status as TrialStatus) : null;
  const createdAt = int(x.createdAt, 0, Number.MAX_SAFE_INTEGER);
  const updatedAt = int(x.updatedAt, 0, Number.MAX_SAFE_INTEGER);
  if (!id || !/^[\w-]+$/.test(id) || !service?.trim() || site === null || manageUrl === null || !status) return null;
  if (manageUrl && !isHttpUrl(manageUrl)) return null;
  if (!isIsoDate(x.startDate) || !isIsoDate(x.chargeDate) || x.chargeDate < x.startDate) return null;
  if (createdAt === null || updatedAt === null) return null;
  const sent = Array.isArray(x.remindersSent) ? x.remindersSent : [];
  const remindersSent = [...new Set(sent.filter((n): n is number => int(n, 0, 366) !== null))];
  const trial: Trial = {
    id,
    service: service.trim(),
    site,
    manageUrl,
    startDate: x.startDate,
    chargeDate: x.chargeDate,
    status,
    createdAt,
    updatedAt,
    remindersSent,
  };
  if (x.duration !== undefined) {
    const duration = parseDuration(x.duration);
    if (!duration) return null;
    trial.duration = duration;
  }
  if (x.price !== undefined) {
    const price = parsePrice(x.price);
    if (!price) return null;
    trial.price = price;
  }
  const resolvedAt = int(x.resolvedAt, 0, Number.MAX_SAFE_INTEGER);
  if (resolvedAt !== null) trial.resolvedAt = resolvedAt;
  return trial;
}

/** Settings with every bad or missing field replaced by its default. */
export function parseSettings(x: unknown): Settings {
  const s = isObject(x) ? x : {};
  const leads = Array.isArray(s.leadDays)
    ? [...new Set(s.leadDays.filter((n): n is number => (LEAD_CHOICES as readonly unknown[]).includes(n)))].sort((a, b) => b - a)
    : null;
  const neverAsk = Array.isArray(s.neverAsk)
    ? [...new Set(s.neverAsk.filter((h): h is string => typeof h === 'string' && /^[a-z0-9.-]{1,253}$/i.test(h)).map((h) => h.toLowerCase()))]
    : null;
  return {
    leadDays: leads ?? [...DEFAULT_SETTINGS.leadDays],
    reminderHour: int(s.reminderHour, 0, 23) ?? DEFAULT_SETTINGS.reminderHour,
    neverAsk: neverAsk ?? [],
    leadsChangedAt: int(s.leadsChangedAt, 0, Number.MAX_SAFE_INTEGER) ?? 0,
  };
}

export const EXPORT_FORMAT = 'trial-clock';
export const EXPORT_VERSION = 1;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: string;
  settings: Settings;
  trials: Trial[];
}

export interface ParsedImport {
  trials: Trial[];
  settings: Settings | null;
  /** Human-readable problems, one per skipped entry. */
  errors: string[];
}

/** Reads an export file. Throws only if it isn't a Trial Clock export at all. */
export function parseImport(json: string): ParsedImport {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isObject(data) || data.format !== EXPORT_FORMAT) throw new Error('That file is not a Trial Clock export.');
  if (typeof data.version !== 'number' || data.version > EXPORT_VERSION) {
    throw new Error('That export was made by a newer version of Trial Clock. Update the extension and try again.');
  }
  if (!Array.isArray(data.trials)) throw new Error('That export has no trials list.');
  const errors: string[] = [];
  const trials: Trial[] = [];
  data.trials.forEach((t, i) => {
    const parsed = parseTrial(t);
    if (parsed) trials.push(parsed);
    else errors.push(`Entry ${i + 1}${isObject(t) && typeof t.service === 'string' ? ` (${t.service.slice(0, 40)})` : ''} was skipped: it is missing a field or has an invalid value.`);
  });
  return { trials, settings: data.settings === undefined ? null : parseSettings(data.settings), errors };
}
