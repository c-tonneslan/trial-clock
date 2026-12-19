// Persistence. Trials and settings live in chrome.storage.sync so they follow
// the user to other computers signed in to the same Chrome profile. Each
// trial is its own key (sync caps a single item at 8 KB). If sync runs out of
// room (100 KB total, 512 items), everything moves to chrome.storage.local on
// this device and the options page says so.
//
// The storage areas are injected so this module is unit-tested against a fake
// that enforces Chrome's real quotas.
import { EXPORT_FORMAT, EXPORT_VERSION, parseSettings, parseTrial } from './validate';
import type { ExportFile, ParsedImport } from './validate';
import { DEFAULT_DEVICE_SETTINGS } from './types';
import type { DeviceSettings, Settings, Trial } from './types';

export interface AreaLike {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface Areas {
  sync: AreaLike;
  local: AreaLike;
}

export type AreaName = 'sync' | 'local';

export const TRIAL_PREFIX = 'trial:';
export const SETTINGS_KEY = 'settings';
/** Always in local: which area holds the data, and why. */
export const META_KEY = 'meta';
/** Always in local: per-device settings. */
export const DEVICE_KEY = 'device';

export interface Meta {
  area: AreaName;
  /** Set when data was moved to local because sync was full. */
  fellBackAt?: number;
}

export function trialKey(id: string): string {
  return `${TRIAL_PREFIX}${id}`;
}

/** Chrome's storage.sync size errors. Rate-limit errors (MAX_WRITE_OPERATIONS_*) are not included: waiting fixes those. */
export function isQuotaError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /QUOTA_BYTES|MAX_ITEMS/.test(msg);
}

function pickTrials(items: Record<string, unknown>): Trial[] {
  const out: Trial[] = [];
  for (const [key, value] of Object.entries(items)) {
    if (!key.startsWith(TRIAL_PREFIX)) continue;
    const t = parseTrial(value);
    if (t && trialKey(t.id) === key) out.push(t);
  }
  return out;
}

export interface ImportResult {
  added: number;
  updated: number;
  unchanged: number;
}

export class TrialStore {
  constructor(private readonly areas: Areas) {}

  async meta(): Promise<Meta> {
    const got = (await this.areas.local.get(META_KEY))[META_KEY] as Partial<Meta> | undefined;
    const meta: Meta = { area: got?.area === 'local' ? 'local' : 'sync' };
    if (typeof got?.fellBackAt === 'number') meta.fellBackAt = got.fellBackAt;
    return meta;
  }

  async areaName(): Promise<AreaName> {
    return (await this.meta()).area;
  }

  private async area(): Promise<AreaLike> {
    return this.areas[await this.areaName()];
  }

  /**
   * Writes to the active area. On a sync quota error, copies everything to
   * local, switches over, and retries there. Returns the area written to.
   */
  private async write(items: Record<string, unknown>, now = Date.now()): Promise<AreaName> {
    const name = await this.areaName();
    try {
      await this.areas[name].set(items);
      return name;
    } catch (e) {
      if (name !== 'sync' || !isQuotaError(e)) throw e;
      await this.fallBackToLocal(now);
      await this.areas.local.set(items);
      return 'local';
    }
  }

  private async fallBackToLocal(now: number): Promise<void> {
    const all = await this.areas.sync.get(null);
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(all)) if (k.startsWith(TRIAL_PREFIX) || k === SETTINGS_KEY) copy[k] = v;
    // Sync data is left in place: deleting it would also delete it on the
    // user's other devices. They keep the copy from before the fallback.
    await this.areas.local.set({ ...copy, [META_KEY]: { area: 'local', fellBackAt: now } satisfies Meta });
  }

  /**
   * Tries to move local data back to sync (after the user deleted old trials,
   * say). Leaves everything in local if it still doesn't fit.
   */
  async moveToSync(): Promise<boolean> {
    if ((await this.areaName()) === 'sync') return true;
    const all = await this.areas.local.get(null);
    const items: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(all)) if (k.startsWith(TRIAL_PREFIX) || k === SETTINGS_KEY) items[k] = v;
    const stale = Object.keys(await this.areas.sync.get(null)).filter((k) => k.startsWith(TRIAL_PREFIX) && !(k in items));
    try {
      if (stale.length) await this.areas.sync.remove(stale);
      await this.areas.sync.set(items);
    } catch (e) {
      if (isQuotaError(e)) return false;
      throw e;
    }
    await this.areas.local.remove(Object.keys(items));
    await this.areas.local.set({ [META_KEY]: { area: 'sync' } satisfies Meta });
    return true;
  }

  async listTrials(): Promise<Trial[]> {
    return pickTrials(await (await this.area()).get(null));
  }

  async getTrial(id: string): Promise<Trial | null> {
    const key = trialKey(id);
    return parseTrial((await (await this.area()).get(key))[key]);
  }

  async saveTrial(trial: Trial): Promise<AreaName> {
    const parsed = parseTrial(trial);
    if (!parsed) throw new Error('Refusing to save an invalid trial.');
    return this.write({ [trialKey(parsed.id)]: parsed });
  }

  async deleteTrial(id: string): Promise<void> {
    await (await this.area()).remove(trialKey(id));
  }

  async getSettings(): Promise<Settings> {
    return parseSettings((await (await this.area()).get(SETTINGS_KEY))[SETTINGS_KEY]);
  }

  async saveSettings(settings: Settings): Promise<AreaName> {
    return this.write({ [SETTINGS_KEY]: parseSettings(settings) });
  }

  async getDevice(): Promise<DeviceSettings> {
    const got = (await this.areas.local.get(DEVICE_KEY))[DEVICE_KEY] as Partial<DeviceSettings> | undefined;
    return { autoDetect: typeof got?.autoDetect === 'boolean' ? got.autoDetect : DEFAULT_DEVICE_SETTINGS.autoDetect };
  }

  async saveDevice(device: DeviceSettings): Promise<void> {
    await this.areas.local.set({ [DEVICE_KEY]: { autoDetect: !!device.autoDetect } });
  }

  async exportData(now = Date.now()): Promise<ExportFile> {
    const trials = (await this.listTrials()).sort((a, b) => a.createdAt - b.createdAt);
    return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: new Date(now).toISOString(), settings: await this.getSettings(), trials };
  }

  /**
   * Merges imported trials by id: new ids are added, an existing id is
   * replaced only if the imported copy was edited more recently. Settings
   * are only applied when `withSettings` is true.
   */
  async importData(file: ParsedImport, withSettings: boolean): Promise<ImportResult> {
    const existing = new Map((await this.listTrials()).map((t) => [t.id, t]));
    const items: Record<string, unknown> = {};
    const result: ImportResult = { added: 0, updated: 0, unchanged: 0 };
    for (const t of file.trials) {
      const cur = existing.get(t.id);
      if (!cur) result.added++;
      else if (t.updatedAt > cur.updatedAt) result.updated++;
      else {
        result.unchanged++;
        continue;
      }
      items[trialKey(t.id)] = t;
    }
    if (withSettings && file.settings) items[SETTINGS_KEY] = { ...file.settings, leadsChangedAt: Date.now() };
    if (Object.keys(items).length) await this.write(items);
    return result;
  }
}

