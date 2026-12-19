// Options page: reminder lead times and hour, the auto-detect opt-in (which
// requests and releases the optional host permission), the never-ask list,
// storage status, and JSON export/import.
import { parseImport } from '../core/validate';
import type { Settings } from '../core/types';
import { ALL_SITES, send, store } from '../shared/ext';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const s = store();

function status(id: string, text: string, kind: 'ok' | 'err' | '' = ''): void {
  const el = $(id);
  el.textContent = text;
  el.className = `status ${kind}`;
}

async function renderReminders(settings: Settings): Promise<void> {
  for (const box of document.querySelectorAll<HTMLInputElement>('input[data-lead]')) {
    box.checked = settings.leadDays.includes(Number(box.dataset.lead));
  }
  $<HTMLSelectElement>('hour').value = String(settings.reminderHour);
}

async function saveReminders(): Promise<void> {
  const leadDays = [...document.querySelectorAll<HTMLInputElement>('input[data-lead]')].filter((b) => b.checked).map((b) => Number(b.dataset.lead));
  const reminderHour = Number($<HTMLSelectElement>('hour').value);
  const current = await s.getSettings();
  await s.saveSettings({ ...current, leadDays, reminderHour, leadsChangedAt: Date.now() });
  status('rem-status', leadDays.length ? 'Saved. Reminders for existing trials were rescheduled.' : 'Saved. All reminders are off.', 'ok');
}

function renderNever(settings: Settings): void {
  const list = $('never');
  list.replaceChildren(
    ...settings.neverAsk.map((host) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = host;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Remove';
      btn.setAttribute('aria-label', `Remove ${host}`);
      btn.addEventListener('click', async () => {
        const cur = await s.getSettings();
        await s.saveSettings({ ...cur, neverAsk: cur.neverAsk.filter((h) => h !== host) });
        renderNever(await s.getSettings());
      });
      li.append(name, btn);
      return li;
    }),
  );
  $('never-empty').hidden = settings.neverAsk.length > 0;
}

async function renderAuto(): Promise<void> {
  const [{ autoDetect }, granted] = await Promise.all([s.getDevice(), chrome.permissions.contains(ALL_SITES)]);
  $<HTMLInputElement>('auto').checked = autoDetect && granted;
}

async function toggleAuto(on: boolean): Promise<void> {
  const box = $<HTMLInputElement>('auto');
  if (on) {
    // Must run directly in the click handler: Chrome only shows the permission dialog for a user gesture.
    const granted = await chrome.permissions.request(ALL_SITES);
    if (!granted) {
      box.checked = false;
      status('auto-status', 'Chrome did not grant the permission, so auto-detect stays off.', 'err');
      return;
    }
    await s.saveDevice({ autoDetect: true });
    status('auto-status', 'On. Pages you open from now on are checked for trial offers.', 'ok');
  } else {
    await s.saveDevice({ autoDetect: false });
    // Fails harmlessly if the permission was never granted (or is required in a test build).
    await chrome.permissions.remove(ALL_SITES).catch(() => false);
    status('auto-status', 'Off. The site permission was removed.', 'ok');
  }
}

async function renderArea(): Promise<void> {
  const meta = await s.meta();
  if (meta.area === 'sync') {
    $('area-status').textContent = 'Trials are saved in Chrome sync storage, so they follow you to other computers signed in to this Chrome profile (if Chrome sync is on).';
    $('to-sync').hidden = true;
  } else {
    const since = meta.fellBackAt ? ` since ${new Date(meta.fellBackAt).toLocaleDateString()}` : '';
    $('area-status').textContent = `Sync storage ran out of room${since}, so trials are now saved on this computer only. Other computers keep the copy from before. Deleting old trials and clicking "Try sync again" moves them back.`;
    $('to-sync').hidden = false;
  }
}

async function exportJson(): Promise<void> {
  const data = await s.exportData();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `trial-clock-${data.exportedAt.slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  status('data-status', `Exported ${data.trials.length} trial${data.trials.length === 1 ? '' : 's'}.`, 'ok');
}

async function importJson(file: File): Promise<void> {
  try {
    const parsed = parseImport(await file.text());
    const withSettings = $<HTMLInputElement>('import-settings').checked;
    const r = await s.importData(parsed, withSettings);
    const parts = [`${r.added} added`, `${r.updated} updated`, `${r.unchanged} already up to date`];
    if (parsed.errors.length) parts.push(`${parsed.errors.length} skipped`);
    status('data-status', `Imported: ${parts.join(', ')}.${parsed.errors.length ? ` ${parsed.errors.join(' ')}` : ''}`, parsed.errors.length ? 'err' : 'ok');
    const settings = await s.getSettings();
    await renderReminders(settings);
    renderNever(settings);
  } catch (e) {
    status('data-status', e instanceof Error ? e.message : String(e), 'err');
  }
}

async function main(): Promise<void> {
  const hour = $<HTMLSelectElement>('hour');
  for (let h = 5; h <= 22; h++) {
    const opt = document.createElement('option');
    opt.value = String(h);
    opt.textContent = new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    hour.append(opt);
  }
  const settings = await s.getSettings();
  await renderReminders(settings);
  renderNever(settings);
  await renderAuto();
  await renderArea();

  for (const box of document.querySelectorAll<HTMLInputElement>('input[data-lead]')) box.addEventListener('change', () => void saveReminders());
  hour.addEventListener('change', () => void saveReminders());
  $('test').addEventListener('click', () => void send({ type: 'test-notification' }));
  $<HTMLInputElement>('auto').addEventListener('change', (e) => void toggleAuto((e.target as HTMLInputElement).checked));
  $('export').addEventListener('click', () => void exportJson());
  $<HTMLInputElement>('import').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void importJson(file).finally(() => (input.value = ''));
  });
  $('to-sync').addEventListener('click', async () => {
    const ok = await s.moveToSync();
    status('data-status', ok ? 'Moved back to sync storage.' : 'Still too much data for sync storage. Delete some old trials first.', ok ? 'ok' : 'err');
    await renderArea();
  });
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'local' && changes.device) await renderAuto();
    if ('settings' in changes) renderNever(await s.getSettings());
  });
}

void main();
