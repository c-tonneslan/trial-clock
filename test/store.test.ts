import { beforeEach, describe, expect, it } from 'vitest';
import { META_KEY, SETTINGS_KEY, TrialStore, isQuotaError, trialKey } from '../src/core/store';
import type { AreaLike } from '../src/core/store';
import { DEFAULT_SETTINGS } from '../src/core/types';
import { parseImport } from '../src/core/validate';
import { trial } from './helpers';

/**
 * An in-memory storage area. With quotas, it enforces chrome.storage.sync's
 * documented limits the way Chrome does: the size of an item is its key
 * length plus its JSON length, and a failing set() writes nothing.
 */
class FakeArea implements AreaLike {
  data = new Map<string, unknown>();
  writes = 0;
  constructor(private readonly quota?: { total: number; perItem: number; maxItems: number }) {}

  async get(keys?: string | string[] | null) {
    const out: Record<string, unknown> = {};
    const want = keys == null ? [...this.data.keys()] : Array.isArray(keys) ? keys : [keys];
    for (const k of want) if (this.data.has(k)) out[k] = structuredClone(this.data.get(k));
    return out;
  }

  async set(items: Record<string, unknown>) {
    if (this.quota) {
      const next = new Map(this.data);
      for (const [k, v] of Object.entries(items)) next.set(k, v);
      let total = 0;
      for (const [k, v] of next) {
        const size = k.length + JSON.stringify(v).length;
        if (size > this.quota.perItem) throw new Error('Resource::kQuotaBytesPerItem quota exceeded (QUOTA_BYTES_PER_ITEM)');
        total += size;
      }
      if (total > this.quota.total) throw new Error('Resource::kQuotaBytes quota exceeded (QUOTA_BYTES)');
      if (next.size > this.quota.maxItems) throw new Error('Resource::kMaxItems quota exceeded (MAX_ITEMS)');
    }
    this.writes++;
    for (const [k, v] of Object.entries(items)) this.data.set(k, structuredClone(v));
  }

  async remove(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.data.delete(k);
  }
}

const SYNC_QUOTA = { total: 102_400, perItem: 8_192, maxItems: 512 };

describe('TrialStore', () => {
  let sync: FakeArea;
  let local: FakeArea;
  let store: TrialStore;
  beforeEach(() => {
    sync = new FakeArea(SYNC_QUOTA);
    local = new FakeArea();
    store = new TrialStore({ sync, local });
  });

  it('stores each trial under its own key in sync by default', async () => {
    const t = trial({ id: 'a1' });
    expect(await store.saveTrial(t)).toBe('sync');
    expect(sync.data.has(trialKey('a1'))).toBe(true);
    expect(local.data.size).toBe(0);
    expect(await store.listTrials()).toEqual([t]);
    expect(await store.getTrial('a1')).toEqual(t);
  });

  it('refuses to save an invalid trial', async () => {
    await expect(store.saveTrial({ ...trial(), chargeDate: 'soon' })).rejects.toThrow(/invalid/);
  });

  it('drops malformed entries when listing', async () => {
    await sync.set({ [trialKey('bad')]: { id: 'bad' }, [trialKey('mismatch')]: trial({ id: 'other' }), unrelated: 1 });
    await store.saveTrial(trial({ id: 'good' }));
    expect((await store.listTrials()).map((t) => t.id)).toEqual(['good']);
  });

  it('deletes', async () => {
    await store.saveTrial(trial({ id: 'a1' }));
    await store.deleteTrial('a1');
    expect(await store.listTrials()).toEqual([]);
  });

  it('returns default settings, then saved ones', async () => {
    expect(await store.getSettings()).toEqual(DEFAULT_SETTINGS);
    await store.saveSettings({ ...DEFAULT_SETTINGS, leadDays: [3, 0], reminderHour: 8 });
    expect(await store.getSettings()).toMatchObject({ leadDays: [3, 0], reminderHour: 8 });
    expect(sync.data.has(SETTINGS_KEY)).toBe(true);
  });

  it('keeps device settings in local only', async () => {
    expect(await store.getDevice()).toEqual({ autoDetect: false });
    await store.saveDevice({ autoDetect: true });
    expect(await store.getDevice()).toEqual({ autoDetect: true });
    expect([...sync.data.keys()]).toEqual([]);
  });

  it('falls back to local when sync is full, without losing or deleting anything', async () => {
    // Fill sync close to its 100 KB limit with long-named trials (~400 bytes each).
    let n = 0;
    try {
      for (; n < 1000; n++) await store.saveTrial(trial({ id: `t${n}`, service: `Service ${n} ${'x'.repeat(150)}` }));
    } catch (e) {
      throw new Error(`save ${n} threw instead of falling back`, { cause: e });
    }
    expect(await store.areaName()).toBe('local');
    expect((await store.meta()).fellBackAt).toBeTypeOf('number');
    // Every trial is readable from the new area.
    expect(await store.listTrials()).toHaveLength(1000);
    // What was in sync before the fallback is still there for other devices.
    const syncCount = [...sync.data.keys()].filter((k) => k.startsWith('trial:')).length;
    expect(syncCount).toBeGreaterThan(100);
    expect(syncCount).toBeLessThan(1000);
    // New writes go to local.
    await store.saveSettings({ ...DEFAULT_SETTINGS, reminderHour: 7 });
    expect((await store.getSettings()).reminderHour).toBe(7);
    expect(local.data.has(SETTINGS_KEY)).toBe(true);
  });

  it('moves back to sync when the data fits again', async () => {
    for (let n = 0; n < 400; n++) await store.saveTrial(trial({ id: `t${n}`, service: 'x'.repeat(150) }));
    expect(await store.areaName()).toBe('local');
    expect(await store.moveToSync()).toBe(false);
    expect(await store.areaName()).toBe('local');
    for (let n = 0; n < 350; n++) await store.deleteTrial(`t${n}`);
    expect(await store.moveToSync()).toBe(true);
    expect(await store.areaName()).toBe('sync');
    expect((await store.listTrials()).length).toBe(50);
    expect([...local.data.keys()].filter((k) => k.startsWith('trial:'))).toEqual([]);
    expect(local.data.get(META_KEY)).toEqual({ area: 'sync' });
  });

  it('does not fall back on errors other than quota', async () => {
    const broken: AreaLike = { get: async () => ({}), set: async () => Promise.reject(new Error('MAX_WRITE_OPERATIONS_PER_MINUTE')), remove: async () => {} };
    const s = new TrialStore({ sync: broken, local });
    await expect(s.saveTrial(trial())).rejects.toThrow(/MAX_WRITE/);
    expect(await s.areaName()).toBe('sync');
  });

  it('exports and re-imports, merging by id and newest edit', async () => {
    const a = trial({ id: 'a', updatedAt: 100 });
    const b = trial({ id: 'b', updatedAt: 100 });
    await store.saveTrial(a);
    await store.saveTrial(b);
    const file = await store.exportData(Date.UTC(2026, 11, 19));
    expect(file).toMatchObject({ format: 'trial-clock', version: 1, exportedAt: '2026-12-19T00:00:00.000Z' });

    const other = new TrialStore({ sync: new FakeArea(SYNC_QUOTA), local: new FakeArea() });
    await other.saveTrial({ ...b, service: 'Newer B', updatedAt: 200 });
    file.trials.push(trial({ id: 'c' }));
    const parsed = parseImport(JSON.stringify(file));
    expect(await other.importData(parsed, false)).toEqual({ added: 2, updated: 0, unchanged: 1 });
    expect((await other.getTrial('b'))!.service).toBe('Newer B');
    expect((await other.listTrials()).map((t) => t.id).sort()).toEqual(['a', 'b', 'c']);
    expect(await other.getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('applies imported settings only when asked', async () => {
    const file = await store.exportData();
    file.settings = { ...DEFAULT_SETTINGS, leadDays: [7, 1], reminderHour: 20 };
    await store.importData(parseImport(JSON.stringify(file)), true);
    expect(await store.getSettings()).toMatchObject({ leadDays: [7, 1], reminderHour: 20 });
  });
});

describe('isQuotaError', () => {
  it('matches size errors but not rate limits', () => {
    expect(isQuotaError(new Error('QUOTA_BYTES quota exceeded'))).toBe(true);
    expect(isQuotaError(new Error('QUOTA_BYTES_PER_ITEM quota exceeded'))).toBe(true);
    expect(isQuotaError(new Error('MAX_ITEMS quota exceeded'))).toBe(true);
    expect(isQuotaError(new Error('MAX_WRITE_OPERATIONS_PER_HOUR quota exceeded'))).toBe(false);
  });
});
