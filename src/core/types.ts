/** A calendar date, `YYYY-MM-DD`, with no time zone. A charge date is a day on the user's calendar. */
export type IsoDate = string;

export type Unit = 'day' | 'week' | 'month' | 'year';

export interface Duration {
  count: number;
  unit: Unit;
}

export type Period = 'week' | 'month' | 'quarter' | 'year';

export interface Price {
  /** Hundredths of the currency unit (cents, pence). Integer, so totals don't drift. */
  cents: number;
  /** ISO 4217 code, e.g. USD. */
  currency: string;
  period?: Period;
  /** How the number was derived when it isn't verbatim, e.g. "$8/mo billed annually". */
  note?: string;
}

export type TrialStatus = 'active' | 'cancelled' | 'kept';

export interface Trial {
  id: string;
  service: string;
  /** Hostname of the page the trial was captured on (empty when added by hand). Used for "already tracking". */
  site: string;
  /** Where the reminder notification takes you. User-provided; defaults to the sign-up page's origin. */
  manageUrl: string;
  startDate: IsoDate;
  chargeDate: IsoDate;
  duration?: Duration;
  price?: Price;
  status: TrialStatus;
  createdAt: number;
  updatedAt: number;
  resolvedAt?: number;
  /** Lead times (days before the charge date) already notified, so a reminder never fires twice. */
  remindersSent: number[];
}

/** Settings that follow the user across devices (chrome.storage.sync). */
export interface Settings {
  /** Days before the charge date to remind; 0 is the morning of. */
  leadDays: number[];
  /** Local hour (0-23) reminders fire at. */
  reminderHour: number;
  /** Hostnames where the auto-detect prompt should never appear. */
  neverAsk: string[];
  /** When leadDays or reminderHour last changed. Reminders scheduled before this are not "missed". */
  leadsChangedAt: number;
}

/** Settings that are specific to one Chrome profile on one device (chrome.storage.local). */
export interface DeviceSettings {
  /** Auto-detect needs a host permission that is granted per device, so the switch is per device too. */
  autoDetect: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  leadDays: [2, 1, 0],
  reminderHour: 9,
  neverAsk: [],
  leadsChangedAt: 0,
};

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = { autoDetect: false };

/** Lead times the options page offers. */
export const LEAD_CHOICES = [7, 3, 2, 1, 0] as const;
