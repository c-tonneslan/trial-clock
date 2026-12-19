// Service worker: turns stored trials into chrome.alarms, shows reminder
// notifications, keeps the toolbar badge current, and registers the
// auto-detect content script only while the user has opted in.
//
// MV3 service workers are stopped when idle and alarms can be lost on an
// extension update, so nothing important lives in memory: every wake-up
// re-reads storage, and startup/install rebuilds every alarm from it.
import { endOfDay, localIsoDate } from '../core/dates';
import type { Draft } from '../core/draft';
import { needsAttention } from '../core/format';
import { alarmName, isReminderAlarm, notificationText, parseAlarmName, planReminders } from '../core/schedule';
import { defaultManageUrl, guessServiceName, siteKey } from '../core/site';
import { META_KEY, SETTINGS_KEY, TRIAL_PREFIX, DEVICE_KEY } from '../core/store';
import type { Trial } from '../core/types';
import { ALL_SITES, DETECT_SCRIPT_ID, store } from '../shared/ext';
import type { Request, Responses } from '../shared/ext';

const TICK = 'tick';
const NOTIFY_PREFIX = 'notify:';

// One task at a time, so an alarm firing during the startup catch-up can't
// send the same reminder twice.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch((e) => console.error('[Trial Clock]', e));
  return run;
}

// ---------------------------------------------------------------- reminders

async function notify(trial: Trial, missed: boolean): Promise<void> {
  const { title, message } = notificationText(trial, localIsoDate(), missed);
  await chrome.notifications.create(`${NOTIFY_PREFIX}${trial.id}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title,
    message,
    buttons: [{ title: trial.manageUrl ? 'Open cancel page' : 'Open Trial Clock' }, { title: 'I cancelled it' }],
    requireInteraction: true,
    priority: 2,
  });
}

/** Marks reminders as sent without touching updatedAt (that field means "last edited by the user"). */
async function markSent(trial: Trial, leads: number[]): Promise<void> {
  const remindersSent = [...new Set([...trial.remindersSent, ...leads])];
  await store().saveTrial({ ...trial, remindersSent });
}

/**
 * Rebuilds every reminder alarm from storage. With `catchUp`, also shows one
 * notification per trial whose reminders were missed while Chrome was closed.
 */
async function reconcile(catchUp: boolean): Promise<void> {
  const s = store();
  const [trials, settings] = await Promise.all([s.listTrials(), s.getSettings()]);
  const now = Date.now();
  const existing = await chrome.alarms.getAll();
  const wanted = new Map<string, number>();
  for (const t of trials) {
    const plan = planReminders(t, settings, now);
    for (const r of plan.upcoming) wanted.set(alarmName(t.id, r.leadDays), r.when);
    if (catchUp && plan.missed.length) {
      await notify(t, true);
      await markSent(t, plan.missed.map((r) => r.leadDays));
    }
  }
  for (const a of existing) {
    if (isReminderAlarm(a.name) && wanted.get(a.name) !== a.scheduledTime) await chrome.alarms.clear(a.name);
  }
  const have = new Set(existing.map((a) => `${a.name}@${a.scheduledTime}`));
  for (const [name, when] of wanted) {
    if (!have.has(`${name}@${when}`)) await chrome.alarms.create(name, { when });
  }
  if (!existing.some((a) => a.name === TICK)) await chrome.alarms.create(TICK, { periodInMinutes: 60 });
  await updateBadge(trials);
}

async function onReminder(trialId: string, leadDays: number): Promise<void> {
  const trial = await store().getTrial(trialId);
  if (!trial || trial.status !== 'active' || trial.remindersSent.includes(leadDays)) return;
  // An alarm that fires days late (the computer was asleep) is stale once the charge day is over.
  if (Date.now() >= endOfDay(trial.chargeDate)) return;
  await notify(trial, false);
  await markSent(trial, [leadDays]);
}

async function updateBadge(trials?: Trial[]): Promise<void> {
  const list = trials ?? (await store().listTrials());
  const n = needsAttention(list, localIsoDate());
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#b45309' });
  await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
  await chrome.action.setTitle({ title: n ? `Trial Clock: ${n} trial${n === 1 ? '' : 's'} billing soon` : 'Trial Clock' });
}

async function openFor(trialId: string): Promise<void> {
  const trial = await store().getTrial(trialId);
  const url = trial?.manageUrl || chrome.runtime.getURL('popup.html');
  await chrome.tabs.create({ url });
}

async function markCancelled(trialId: string): Promise<void> {
  const s = store();
  const trial = await s.getTrial(trialId);
  if (!trial) return;
  const now = Date.now();
  await s.saveTrial({ ...trial, status: 'cancelled', resolvedAt: now, updatedAt: now });
}

// ---------------------------------------------------------------- auto-detect

/**
 * Registers the detection script on every site only when the user turned
 * auto-detect on AND Chrome granted the optional host permission. If the
 * permission was revoked from chrome://extensions, the setting turns off.
 */
async function syncAutoDetect(): Promise<void> {
  const s = store();
  const { autoDetect } = await s.getDevice();
  const granted = await chrome.permissions.contains(ALL_SITES);
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [DETECT_SCRIPT_ID] })).length > 0;
  if (autoDetect && granted && !registered) {
    await chrome.scripting.registerContentScripts([
      { id: DETECT_SCRIPT_ID, matches: ['http://*/*', 'https://*/*'], js: ['detect.js'], runAt: 'document_idle', allFrames: false, persistAcrossSessions: true },
    ]);
  } else if ((!autoDetect || !granted) && registered) {
    await chrome.scripting.unregisterContentScripts({ ids: [DETECT_SCRIPT_ID] });
  }
  if (autoDetect && !granted) await s.saveDevice({ autoDetect: false });
}

async function snoozed(): Promise<string[]> {
  const got = (await chrome.storage.session.get('snoozed')).snoozed;
  return Array.isArray(got) ? (got as string[]) : [];
}

async function shouldPrompt(site: string): Promise<boolean> {
  const s = store();
  const [device, settings, trials, snoozedSites] = await Promise.all([s.getDevice(), s.getSettings(), s.listTrials(), snoozed()]);
  if (!device.autoDetect || !site) return false;
  if (settings.neverAsk.includes(site) || snoozedSites.includes(site)) return false;
  return !trials.some((t) => t.status === 'active' && t.site === site);
}

// ---------------------------------------------------------------- messages

async function handle(req: Request, sender: chrome.runtime.MessageSender): Promise<Responses[Request['type']]> {
  const senderSite = sender.tab?.url ? siteKey(sender.tab.url) : '';
  switch (req.type) {
    case 'should-prompt':
      return { prompt: senderSite === req.site && (await shouldPrompt(req.site)) };
    case 'open-draft': {
      // Site and manage URL come from the tab Chrome says sent the message,
      // never from the page, so a page can't point the reminder elsewhere.
      if (!sender.tab?.url) return { ok: false };
      const draft: Draft = {
        service: req.service.slice(0, 80) || guessServiceName({ hostname: new URL(sender.tab.url).hostname }),
        site: senderSite,
        manageUrl: defaultManageUrl(sender.tab.url),
        candidates: Array.isArray(req.candidates) ? req.candidates.slice(0, 5) : [],
      };
      await chrome.storage.session.set({ draft });
      await chrome.windows.create({ url: chrome.runtime.getURL('popup.html?draft=1'), type: 'popup', width: 400, height: 680 });
      return { ok: true };
    }
    case 'take-draft': {
      const draft = ((await chrome.storage.session.get('draft')).draft as Draft | undefined) ?? null;
      await chrome.storage.session.remove('draft');
      return { draft };
    }
    case 'snooze-site': {
      if (senderSite !== req.site) return { ok: false };
      await chrome.storage.session.set({ snoozed: [...new Set([...(await snoozed()), req.site])] });
      return { ok: true };
    }
    case 'never-ask': {
      if (senderSite !== req.site) return { ok: false };
      const s = store();
      const settings = await s.getSettings();
      if (!settings.neverAsk.includes(req.site)) await s.saveSettings({ ...settings, neverAsk: [...settings.neverAsk, req.site].sort() });
      return { ok: true };
    }
    case 'test-notification':
      await chrome.notifications.create(`test:${Date.now()}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
        title: 'Trial Clock test',
        message: 'Notifications work. Reminders will look like this.',
        priority: 1,
      });
      return { ok: true };
  }
}

chrome.runtime.onMessage.addListener((req: Request, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  handle(req, sender).then(sendResponse, (e) => {
    console.error('[Trial Clock]', e);
    sendResponse({ ok: false });
  });
  return true;
});

// ---------------------------------------------------------------- lifecycle

chrome.runtime.onInstalled.addListener(() => {
  void serial(async () => {
    await reconcile(false);
    await syncAutoDetect();
  });
});

chrome.runtime.onStartup.addListener(() => {
  void serial(async () => {
    await reconcile(true);
    await syncAutoDetect();
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  void serial(async () => {
    if (alarm.name === TICK) return reconcile(true);
    const r = parseAlarmName(alarm.name);
    if (r) await onReminder(r.trialId, r.leadDays);
  });
});

let pending: ReturnType<typeof setTimeout> | undefined;
chrome.storage.onChanged.addListener((changes, area) => {
  const keys = Object.keys(changes);
  if (area === 'local' && keys.includes(DEVICE_KEY)) void serial(syncAutoDetect);
  if (area !== 'sync' && area !== 'local') return;
  if (!keys.some((k) => k.startsWith(TRIAL_PREFIX) || k === SETTINGS_KEY || k === META_KEY)) return;
  // Changes arrive from the popup, the options page, an import, or another
  // device through sync. Batch bursts into one rebuild.
  clearTimeout(pending);
  pending = setTimeout(() => void serial(() => reconcile(false)), 250);
});

chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith(NOTIFY_PREFIX)) return;
  void openFor(id.slice(NOTIFY_PREFIX.length));
  void chrome.notifications.clear(id);
});

chrome.notifications.onButtonClicked.addListener((id, index) => {
  if (!id.startsWith(NOTIFY_PREFIX)) return;
  const trialId = id.slice(NOTIFY_PREFIX.length);
  void (index === 0 ? openFor(trialId) : serial(() => markCancelled(trialId)));
  void chrome.notifications.clear(id);
});

chrome.permissions.onRemoved.addListener(() => void serial(syncAutoDetect));
chrome.permissions.onAdded.addListener(() => void serial(syncAutoDetect));
