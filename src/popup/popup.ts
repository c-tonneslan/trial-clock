// Toolbar popup: the list of trials, and the confirm form used for new
// trials (pre-filled from the page) and for edits. Also opened in its own
// small window, with ?draft=1, when you click "Remind me" on the on-page
// prompt.
import { localIsoDate } from '../core/dates';
import { AUTO_PROMPT_MIN_SCORE, detectOffers } from '../core/detect';
import type { Candidate } from '../core/detect';
import { CURRENCIES, editedTrial, formFromDraft, formFromTrial, newTrial, validateForm, withComputedCharge } from '../core/draft';
import type { Draft, FormErrors, FormValues } from '../core/draft';
import { avoidedTotals, describeDue, describeTrial, formatDate, formatPrice, formatTotals, history, sortByUrgency } from '../core/format';
import { buildCalendar, icsFileName, trialEvent } from '../core/ics';
import { remindersFor } from '../core/schedule';
import { defaultManageUrl, guessServiceName, siteKey } from '../core/site';
import type { PageSnapshot } from '../core/snapshot';
import type { Settings, Trial, Unit, Period } from '../core/types';
import { send, store } from '../shared/ext';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const isWindow = new URLSearchParams(location.search).has('draft');
const s = store();

let trials: Trial[] = [];
let settings: Settings;
/** What the form is doing: adding (with the draft it came from) or editing a trial. */
let mode: { kind: 'new'; draft: Draft } | { kind: 'edit'; trial: Trial } | null = null;
let values: FormValues;

function today(): string {
  return localIsoDate();
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...children);
  return e;
}

// ---------------------------------------------------------------- list

async function load(): Promise<void> {
  [trials, settings] = await Promise.all([s.listTrials(), s.getSettings()]);
}

function renderList(): void {
  const t = today();
  const active = sortByUrgency(trials);
  const list = $('active');
  list.replaceChildren(...active.map((trial) => card(trial, t)));
  $('empty').hidden = active.length > 0;

  const past = history(trials);
  $('history-box').hidden = past.length === 0;
  $('history-count').textContent = `(${past.length})`;
  $('history').replaceChildren(...past.map(historyRow));

  const totals = avoidedTotals(trials);
  const avoided = $('avoided');
  avoided.hidden = totals.size === 0;
  if (totals.size) {
    const n = trials.filter((x) => x.status === 'cancelled' && x.price).length;
    avoided.replaceChildren(
      'Charges avoided (estimate): ',
      h('b', {}, formatTotals(totals)),
      h('small', {}, `The first charge of ${n} trial${n === 1 ? '' : 's'} you marked cancelled, at the price you saved. Not converted between currencies.`),
    );
  }
}

function card(trial: Trial, t: string): HTMLLIElement {
  const due = describeDue(trial.chargeDate, t);
  const meta = [trial.price ? formatPrice(trial.price) : 'Price not set', formatDate(trial.chargeDate, t)].join(' · ');
  const li = h('li', { class: 'card' });
  li.dataset.id = trial.id;
  const head = h('div', { class: 'card-head' }, h('p', { class: 'service', title: trial.service }, trial.service), h('span', { class: `pill ${due.tone}` }, due.text));
  const cancelled = h('button', { class: 'btn', type: 'button', title: 'You cancelled before the charge' }, 'I cancelled');
  const kept = h('button', { class: 'btn', type: 'button', title: 'You are keeping the subscription' }, 'Keeping it');
  cancelled.dataset.action = 'cancelled';
  kept.dataset.action = 'kept';
  cancelled.addEventListener('click', () => void resolve(trial, 'cancelled'));
  kept.addEventListener('click', () => void resolve(trial, 'kept'));

  const links = h('span', { class: 'links' });
  if (trial.manageUrl) links.append(h('a', { href: trial.manageUrl, target: '_blank', rel: 'noopener noreferrer', className: 'linkish', title: 'Open the cancel or manage page' }, 'Cancel page'));
  const cal = h('button', { class: 'linkish', type: 'button', title: 'Download an .ics file with reminders for your calendar app' }, 'Calendar');
  cal.dataset.action = 'calendar';
  cal.addEventListener('click', () => downloadIcs(trial));
  const edit = h('button', { class: 'linkish', type: 'button' }, 'Edit');
  edit.dataset.action = 'edit';
  edit.addEventListener('click', () => openForm({ kind: 'edit', trial }));
  const del = h('button', { class: 'linkish danger', type: 'button' }, 'Delete');
  del.addEventListener('click', () => confirmDelete(li, trial));
  links.append(cal, edit, del);

  li.append(head, h('p', { class: 'meta' }, meta), h('div', { class: 'card-actions' }, cancelled, kept, links));
  return li;
}

function historyRow(trial: Trial): HTMLLIElement {
  const when = trial.resolvedAt ? new Date(trial.resolvedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  const undo = h('button', { class: 'linkish', type: 'button', title: 'Move back to active trials' }, 'Undo');
  undo.addEventListener('click', () => void reopen(trial));
  const del = h('button', { class: 'linkish danger', type: 'button' }, 'Delete');
  del.addEventListener('click', () => void remove(trial));
  return h(
    'li',
    {},
    h('span', { class: 'h-name', title: trial.service }, trial.service),
    h('span', { class: 'h-status' }, `${trial.status === 'cancelled' ? 'Cancelled' : 'Kept'}${when ? ` ${when}` : ''}${trial.price ? ` · ${formatPrice(trial.price)}` : ''}`),
    undo,
    del,
  );
}

function confirmDelete(li: HTMLLIElement, trial: Trial): void {
  if (li.querySelector('.confirm')) return;
  const yes = h('button', { class: 'linkish danger', type: 'button' }, 'Delete');
  const no = h('button', { class: 'linkish', type: 'button' }, 'Keep');
  const box = h('div', { class: 'confirm', role: 'alert' }, `Delete ${trial.service} and its reminders?`, yes, no);
  yes.addEventListener('click', () => void remove(trial));
  no.addEventListener('click', () => box.remove());
  li.append(box);
  no.focus();
}

async function resolve(trial: Trial, status: 'cancelled' | 'kept'): Promise<void> {
  const now = Date.now();
  await s.saveTrial({ ...trial, status, resolvedAt: now, updatedAt: now });
  await refresh();
}

async function reopen(trial: Trial): Promise<void> {
  const next: Trial = { ...trial, status: 'active', updatedAt: Date.now() };
  delete next.resolvedAt;
  await s.saveTrial(next);
  await refresh();
}

async function remove(trial: Trial): Promise<void> {
  await s.deleteTrial(trial.id);
  await refresh();
}

function downloadIcs(trial: Trial): void {
  const ics = buildCalendar([trialEvent(trial, settings)], Date.now(), chrome.runtime.getManifest().version);
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = h('a', { href: url, download: icsFileName(trial.service) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function refresh(): Promise<void> {
  await load();
  renderList();
}

// ---------------------------------------------------------------- reading the page

async function readActiveTab(): Promise<{ draft: Draft; problem?: string }> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ?? '';
  const empty: Draft = { service: '', site: '', manageUrl: '', candidates: [] };
  if (!tab?.id || !/^https?:/.test(url)) {
    return { draft: empty, problem: 'Chrome doesn’t let extensions read this kind of page. Fill in the details below.' };
  }
  const base: Draft = { service: guessServiceName({ hostname: new URL(url).hostname, title: tab.title ?? '' }), site: siteKey(url), manageUrl: defaultManageUrl(url), candidates: [] };
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['collect.js'] });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.__trialClockCollect?.() ?? null });
    const snap = res?.result as PageSnapshot | null | undefined;
    if (!snap) throw new Error('no snapshot');
    return {
      draft: {
        ...base,
        service: guessServiceName({ hostname: new URL(url).hostname, title: snap.title, siteName: snap.siteName, appName: snap.appName }),
        candidates: detectOffers(snap.blocks).slice(0, 5),
      },
    };
  } catch {
    return { draft: base, problem: 'Couldn’t read this page (Chrome blocks extensions on some sites). Fill in the details below.' };
  }
}

// ---------------------------------------------------------------- form

const FIELDS = ['service', 'durationCount', 'durationUnit', 'startDate', 'chargeDate', 'priceAmount', 'currency', 'period', 'manageUrl'] as const;

function candidateLabel(c: Candidate): string {
  return `${describeTrial(c.duration)}${c.price ? `, then ${formatPrice(c.price)}` : ''}`;
}

function writeForm(): void {
  for (const f of FIELDS) {
    const input = $<HTMLInputElement | HTMLSelectElement>(f);
    input.value = String(values[f]);
  }
  renderSchedule();
}

function readForm(): void {
  values = {
    ...values,
    service: $<HTMLInputElement>('service').value,
    durationCount: $<HTMLInputElement>('durationCount').value,
    durationUnit: $<HTMLSelectElement>('durationUnit').value as Unit,
    startDate: $<HTMLInputElement>('startDate').value,
    chargeDate: $<HTMLInputElement>('chargeDate').value,
    priceAmount: $<HTMLInputElement>('priceAmount').value,
    currency: $<HTMLSelectElement>('currency').value,
    period: $<HTMLSelectElement>('period').value as Period | '',
    manageUrl: $<HTMLInputElement>('manageUrl').value,
  };
}

function showErrors(errors: FormErrors): void {
  for (const f of FIELDS) {
    const msg = errors[f] ?? '';
    const input = $(f);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    const slot = document.querySelector<HTMLElement>(`.err[data-for="${f}"]`);
    if (slot) slot.textContent = msg;
  }
}

function renderSchedule(): void {
  const out = $('schedule');
  const r = validateForm(values);
  if (!r.ok || !settings.leadDays.length) {
    out.textContent = settings.leadDays.length ? '' : 'Reminders are turned off in Options. You can still add it to your calendar after saving.';
    return;
  }
  const probe: Trial = newTrial(r.value, '', 'probe', Date.now());
  const now = Date.now();
  const times = remindersFor(probe, settings).filter((x) => x.when > now);
  if (!times.length) {
    out.textContent = 'Every reminder time for this date has already passed.';
    return;
  }
  const hour = new Date(times[0]!.when).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const days = times.map((x) => formatDate(localIsoDate(new Date(x.when)), today()));
  out.textContent = `Reminders at ${hour} on ${days.join(', ')}. They only appear while Chrome is running.`;
}

function setFound(draft: Draft, chosen: Candidate | undefined, problem?: string): void {
  const box = $('found');
  box.replaceChildren();
  if (problem) box.append(problem);
  else if (chosen && chosen.score >= AUTO_PROMPT_MIN_SCORE) box.append('Found on this page: ', h('q', {}, chosen.snippet));
  else if (chosen) box.append('Possible match, please check it: ', h('q', {}, chosen.snippet));
  else if (mode?.kind === 'new') box.append('No trial offer found on this page. Fill in the length and date below.');
  if (chosen?.noCardRequired) box.append(h('span', { class: 'warn' }, 'This page says no card is required, so the trial may simply end without billing.'));
  if (chosen?.price?.note) $('price-note').textContent = `Computed from “${chosen.price.note}”.`;
  $('price-note').hidden = !chosen?.price?.note;

  const choiceRow = $('choice-row');
  choiceRow.hidden = draft.candidates.length < 2;
  if (draft.candidates.length >= 2) {
    const select = $<HTMLSelectElement>('choice');
    select.replaceChildren(...draft.candidates.map((c, i) => h('option', { value: String(i) }, candidateLabel(c))));
    select.value = String(Math.max(0, draft.candidates.indexOf(chosen!)));
  }
}

function openForm(next: NonNullable<typeof mode>, problem?: string): void {
  mode = next;
  if (next.kind === 'new') {
    const top = next.draft.candidates[0];
    values = formFromDraft(next.draft, top, today());
    setFound(next.draft, top, problem);
    $('form-title').textContent = 'Track a trial';
    $('save').textContent = 'Save reminder';
  } else {
    values = formFromTrial(next.trial);
    setFound({ service: '', site: '', manageUrl: '', candidates: [] }, undefined);
    $('form-title').textContent = `Edit ${next.trial.service}`;
    $('save').textContent = 'Save changes';
  }
  showErrors({});
  writeForm();
  $('list-view').hidden = true;
  $('form-view').hidden = false;
  $<HTMLInputElement>('service').focus();
}

function closeForm(): void {
  if (isWindow) {
    window.close();
    return;
  }
  mode = null;
  $('form-view').hidden = true;
  $('list-view').hidden = false;
}

async function save(e: Event): Promise<void> {
  e.preventDefault();
  readForm();
  const r = validateForm(values);
  if (!r.ok) {
    showErrors(r.errors);
    const first = FIELDS.find((f) => r.errors[f]);
    if (first) $(first).focus();
    return;
  }
  showErrors({});
  const btn = $<HTMLButtonElement>('save');
  btn.disabled = true;
  try {
    const now = Date.now();
    if (mode?.kind === 'edit') await s.saveTrial(editedTrial(mode.trial, r.value, now));
    else await s.saveTrial(newTrial(r.value, mode?.kind === 'new' ? mode.draft.site : '', crypto.randomUUID(), now));
    await refresh();
    closeForm();
  } catch (err) {
    $('schedule').textContent = `Couldn’t save: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    btn.disabled = false;
  }
}

function wireForm(): void {
  $<HTMLSelectElement>('currency').replaceChildren(...CURRENCIES.map((c) => h('option', { value: c }, c)));
  const form = $<HTMLFormElement>('form');
  form.addEventListener('submit', (e) => void save(e));
  $('back').addEventListener('click', closeForm);
  form.addEventListener('input', (e) => {
    const id = (e.target as HTMLElement).id;
    readForm();
    if (id === 'chargeDate') values.chargeDateEdited = true;
    if (id === 'durationCount' || id === 'durationUnit' || id === 'startDate') {
      values = withComputedCharge(values);
      $<HTMLInputElement>('chargeDate').value = values.chargeDate;
    }
    renderSchedule();
  });
  $<HTMLSelectElement>('choice').addEventListener('change', (e) => {
    if (mode?.kind !== 'new') return;
    const c = mode.draft.candidates[Number((e.target as HTMLSelectElement).value)];
    readForm();
    const fresh = formFromDraft(mode.draft, c, values.startDate || today());
    values = withComputedCharge({ ...values, ...pick(fresh, ['durationCount', 'durationUnit', 'priceAmount', 'currency', 'period']), chargeDateEdited: false });
    setFound(mode.draft, c);
    writeForm();
  });
}

function pick<T extends object, K extends keyof T>(o: T, keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) out[k] = o[k];
  return out;
}

// ---------------------------------------------------------------- start

async function main(): Promise<void> {
  if (isWindow) document.body.classList.add('window');
  wireForm();
  await load();
  renderList();
  $('track').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('track');
    btn.disabled = true;
    const { draft, problem } = await readActiveTab();
    btn.disabled = false;
    openForm({ kind: 'new', draft }, problem);
  });
  $('add-manual').addEventListener('click', () => openForm({ kind: 'new', draft: { service: '', site: '', manageUrl: '', candidates: [] } }, 'Enter the trial details below.'));
  chrome.storage.onChanged.addListener((_changes, area) => {
    if ((area === 'sync' || area === 'local') && !mode) void refresh();
  });
  if (isWindow) {
    const { draft } = await send({ type: 'take-draft' });
    if (draft) openForm({ kind: 'new', draft });
  }
}

void main();
