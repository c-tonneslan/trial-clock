// End-to-end check: loads dist/ as an unpacked extension in Chrome for Testing
// (new headless mode), serves fixture pages for invented services from a local
// server, and drives the real popup and on-page prompt. Saves the README
// screenshots to docs/screenshots/.
//
//   npm run e2e
//   E2E_HEADFUL=1 npm run e2e   # watch it
//
// Two browser sessions:
//   A. The extension exactly as built (no host permissions). The popup is
//      opened with Puppeteer's triggerExtensionAction, which is the same as
//      clicking the toolbar button, so activeTab is granted the real way.
//   B. A copy of dist/ whose manifest grants <all_urls> up front, because
//      headless Chrome can't click "Allow" on the optional-permission dialog.
//      Everything after the dialog (registering the script, the prompt,
//      "Remind me", "never ask", turning it off) runs unmodified.
import puppeteer from 'puppeteer';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const fixtures = path.join(root, 'e2e', 'fixtures');
const shots = path.join(root, 'docs', 'screenshots');
const TIMEOUT = 15_000;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

// ---------------------------------------------------------------- dates, computed the same way the extension does
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
const plusDays = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
const plusMonths = (n) => {
  const d = new Date(now.getFullYear(), now.getMonth() + n, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth(), Math.min(now.getDate(), last));
};
const TODAY = iso(now);
/** Local 9:00 `lead` days before an ISO date, as epoch ms. */
const nineAm = (isoDate, lead) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d - lead, 9, 0, 0, 0).getTime();
};

// ---------------------------------------------------------------- fixture server: one fictional site per *.test hostname
const server = createServer(async (req, res) => {
  const host = (req.headers.host ?? '').split(':')[0];
  const file = req.url === '/' || req.url?.startsWith('/?') ? `${host.split('.')[0]}.html` : req.url?.slice(1);
  try {
    if (!file || file.includes('..') || file.includes('/')) throw new Error('bad path');
    const body = await readFile(path.join(fixtures, file));
    res.writeHead(200, { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const site = (name) => `http://${name}.test:${PORT}/`;

await mkdir(shots, { recursive: true });
const tmp = await mkdtemp(path.join(tmpdir(), 'trial-clock-e2e-'));

async function launch(extPath, profile) {
  const browser = await puppeteer.launch({
    headless: process.env.E2E_HEADFUL ? false : true,
    enableExtensions: [extPath],
    pipe: true,
    userDataDir: profile,
    args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--lang=en-US',
      `--host-resolver-rules=MAP *.test 127.0.0.1`,
      '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
    ],
  });
  const swTarget = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'), { timeout: TIMEOUT });
  const extId = new URL(swTarget.url()).host;
  const extension = (await browser.extensions()).get(extId);
  // The worker can be stopped when idle; always ask for the current one.
  const sw = async () => {
    const t = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url() === `chrome-extension://${extId}/background.js`, { timeout: TIMEOUT });
    return t.worker();
  };
  return { browser, extId, extension, sw };
}

const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));

async function openPopup(ctx, page) {
  await page.bringToFront();
  await page.triggerExtensionAction(ctx.extension);
  const target = await ctx.browser.waitForTarget((t) => t.url() === `chrome-extension://${ctx.extId}/popup.html`, { timeout: TIMEOUT });
  const popup = await target.asPage();
  await popup.waitForSelector('#track');
  await popup.waitForFunction(() => document.querySelector('#active') !== null);
  return popup;
}

const formValues = (popup) =>
  popup.evaluate(() => {
    const v = (id) => document.getElementById(id).value;
    return {
      visible: !document.getElementById('form-view').hidden,
      found: document.getElementById('found').textContent.trim(),
      service: v('service'),
      durationCount: v('durationCount'),
      durationUnit: v('durationUnit'),
      startDate: v('startDate'),
      chargeDate: v('chargeDate'),
      priceAmount: v('priceAmount'),
      currency: v('currency'),
      period: v('period'),
      manageUrl: v('manageUrl'),
      choices: [...document.querySelectorAll('#choice option')].map((o) => o.textContent),
      choiceVisible: !document.getElementById('choice-row').hidden,
      schedule: document.getElementById('schedule').textContent,
    };
  });

async function trackHere(popup) {
  await popup.click('#track');
  await popup.waitForFunction(() => !document.getElementById('form-view').hidden, { timeout: TIMEOUT });
  return formValues(popup);
}

async function saveForm(popup) {
  await popup.click('#save');
  await popup.waitForFunction(() => !document.getElementById('list-view').hidden, { timeout: TIMEOUT });
}

async function setInput(page, selector, value) {
  await page.$eval(
    selector,
    (el, value) => {
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    value,
  );
}

const storedTrials = async (ctx) =>
  (await ctx.sw()).evaluate(async () => {
    const meta = (await chrome.storage.local.get('meta')).meta;
    const area = meta?.area === 'local' ? chrome.storage.local : chrome.storage.sync;
    const all = await area.get(null);
    return Object.entries(all)
      .filter(([k]) => k.startsWith('trial:'))
      .map(([, v]) => v);
  });

const reminderAlarms = async (ctx) =>
  (await ctx.sw()).evaluate(async () => (await chrome.alarms.getAll()).filter((a) => a.name.startsWith('remind:')).map((a) => ({ name: a.name, when: a.scheduledTime })));

async function waitFor(fn, { timeout = TIMEOUT, interval = 200 } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await settle(interval);
  }
  return last;
}

let a;
let b;
try {
  // ================================================================ A: the extension as shipped
  a = await launch(dist, path.join(tmp, 'profile-a'));
  console.log(`Chrome ${await a.browser.version()}, extension ${a.extId}, fixtures on port ${PORT}`);

  const perms = await (await a.sw()).evaluate(async () => ({ manifest: chrome.runtime.getManifest(), granted: await chrome.permissions.getAll() }));
  check(
    'manifest asks for no host permissions; <all_urls> is optional only',
    !perms.manifest.host_permissions && !perms.manifest.content_scripts && JSON.stringify(perms.manifest.optional_host_permissions) === '["<all_urls>"]',
    `permissions=${perms.manifest.permissions.join(',')}`,
  );
  check('no site access is granted after install', perms.granted.origins.length === 0, JSON.stringify(perms.granted.origins));

  const page = await a.browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  // ---- Brindlecast: simple hero offer
  await page.goto(site('brindlecast'), { waitUntil: 'domcontentloaded' });
  let popup = await openPopup(a, page);
  check('popup opens from the toolbar action with an empty list', await popup.$eval('#empty', (e) => !e.hidden));
  let f = await trackHere(popup);
  const brindleCharge = iso(plusDays(7));
  check(
    'Brindlecast: form pre-filled from the page (name, 7 days, $9.99/month, today, charge date)',
    f.service === 'Brindlecast' && f.durationCount === '7' && f.durationUnit === 'day' && f.priceAmount === '9.99' && f.currency === 'USD' && f.period === 'month' && f.startDate === TODAY && f.chargeDate === brindleCharge && f.manageUrl === `http://brindlecast.test:${PORT}`,
    JSON.stringify(f),
  );
  check('Brindlecast: shows the sentence the offer came from', /Start your 7-day free trial/.test(f.found), f.found);
  check('Brindlecast: previews the reminder schedule', /^Reminders at /.test(f.schedule), f.schedule);
  await popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await settle();
  await popup.screenshot({ path: path.join(shots, 'popup-form.png'), fullPage: true });
  check('nothing saved before confirming', (await storedTrials(a)).length === 0);
  await saveForm(popup);
  const trialsAfterOne = await storedTrials(a);
  check('Brindlecast: saved after confirming', trialsAfterOne.length === 1 && trialsAfterOne[0].site === 'brindlecast.test', JSON.stringify(trialsAfterOne[0]));
  const brindleId = trialsAfterOne[0]?.id;
  const expectedAlarms = [2, 1, 0].map((lead) => ({ name: `remind:${brindleId}:${lead}`, when: nineAm(brindleCharge, lead) })).filter((x) => x.when > Date.now());
  const alarms = await waitFor(async () => {
    const got = await reminderAlarms(a);
    return got.length === expectedAlarms.length ? got : null;
  });
  const alarmsOk =
    Array.isArray(alarms) && expectedAlarms.every((e) => alarms.some((x) => x.name === e.name && Math.abs(x.when - e.when) < 1000));
  check(`alarms scheduled for 2 days, 1 day and the morning of the charge, at 9:00 local`, alarmsOk, JSON.stringify(alarms));
  await popup.close();

  // ---- Fernwick: several plans under one trial line
  await page.goto(site('fernwick'), { waitUntil: 'domcontentloaded' });
  popup = await openPopup(a, page);
  f = await trackHere(popup);
  check(
    'Fernwick: multi-plan page offers each plan price, first plan pre-selected',
    f.choiceVisible && f.choices.length === 3 && f.choices.every((c) => c.startsWith('14-day free trial, then $')) && f.priceAmount === '8' && f.service === 'Fernwick Fitness',
    JSON.stringify({ choices: f.choices, price: f.priceAmount, service: f.service }),
  );
  await popup.select('#choice', '1');
  f = await formValues(popup);
  check('Fernwick: picking another offer updates the price', f.priceAmount === '14' && f.chargeDate === iso(plusDays(14)), `${f.priceAmount} ${f.chargeDate}`);
  await saveForm(popup);
  await popup.close();

  // ---- Hollowpine: euros and calendar months
  await page.goto(site('hollowpine'), { waitUntil: 'domcontentloaded' });
  popup = await openPopup(a, page);
  f = await trackHere(popup);
  check(
    'Hollowpine: 1 month, EUR 4.99 per month, charge date one calendar month out',
    f.service === 'Hollowpine Cloud' && f.durationCount === '1' && f.durationUnit === 'month' && f.priceAmount === '4.99' && f.currency === 'EUR' && f.period === 'month' && f.chargeDate === iso(plusMonths(1)),
    JSON.stringify(f),
  );
  await saveForm(popup);
  await popup.close();

  // ---- Tumbleweed: look-alikes only, then add a trial by hand
  await page.goto(site('tumbleweed'), { waitUntil: 'domcontentloaded' });
  popup = await openPopup(a, page);
  f = await trackHere(popup);
  check('Tumbleweed (shop look-alikes): no offer found, length left blank', /No trial offer found/.test(f.found) && f.durationCount === '' && f.chargeDate === '', f.found);
  await popup.click('#back');
  await popup.click('#add-manual');
  await popup.waitForFunction(() => !document.getElementById('form-view').hidden);
  await setInput(popup, '#service', 'Quarry Lane Press');
  await setInput(popup, '#durationCount', '7');
  await setInput(popup, '#startDate', iso(plusDays(-6)));
  await setInput(popup, '#priceAmount', '4.99');
  await popup.select('#period', 'week');
  f = await formValues(popup);
  check('manual entry: charge date follows start + length', f.chargeDate === iso(plusDays(1)), f.chargeDate);
  await saveForm(popup);

  // ---- List, cancel one, avoided total
  const listText = () =>
    popup.evaluate(() =>
      [...document.querySelectorAll('#active .card')].map((c) => ({
        name: c.querySelector('.service').textContent,
        due: c.querySelector('.pill').textContent,
        tone: c.querySelector('.pill').className,
        meta: c.querySelector('.meta').textContent,
      })),
    );
  let list = await listText();
  check(
    'list is sorted by urgency with countdowns',
    list.length === 4 && list[0].name === 'Quarry Lane Press' && list[0].due === 'Bills tomorrow' && list[1].due === 'Bills in 7 days' && list[2].due === 'Bills in 14 days',
    JSON.stringify(list.map((x) => `${x.name}: ${x.due}`)),
  );
  await popup.evaluate(() => {
    const card = [...document.querySelectorAll('#active .card')].find((c) => c.querySelector('.service').textContent === 'Hollowpine Cloud');
    card.querySelector('[data-action="cancelled"]').click();
  });
  await popup.waitForFunction(() => !document.getElementById('avoided').hidden, { timeout: TIMEOUT });
  const avoided = await popup.$eval('#avoided', (e) => e.textContent);
  list = await listText();
  check('marking a trial cancelled moves it to history and adds it to the estimate', list.length === 3 && /Charges avoided \(estimate\): €4\.99/.test(avoided), avoided);
  const badge = await waitFor(async () => {
    const got = await (await a.sw()).evaluate(() => chrome.action.getBadgeText({}));
    return got === '1' ? got : null;
  }, { timeout: 5000 });
  check('toolbar badge counts trials billing within 3 days', badge === '1', `badge="${badge}"`);
  // ---- Calendar export from the popup
  const downloads = path.join(tmp, 'downloads');
  await mkdir(downloads, { recursive: true });
  const cdp = await a.browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
  await popup.evaluate(() => {
    const card = [...document.querySelectorAll('#active .card')].find((c) => c.querySelector('.service').textContent === 'Brindlecast');
    card.querySelector('[data-action="calendar"]').click();
  });
  const icsName = await waitFor(async () => (await readdir(downloads)).find((n) => n.endsWith('.ics')));
  const ics = icsName ? await readFile(path.join(downloads, icsName), 'utf8') : '';
  check(
    'Calendar downloads an .ics with an all-day event and 3 VALARMs',
    icsName === 'brindlecast-trial.ics' &&
      ics.startsWith('BEGIN:VCALENDAR\r\n') &&
      ics.includes(`DTSTART;VALUE=DATE:${brindleCharge.replace(/-/g, '')}`) &&
      (ics.match(/BEGIN:VALARM/g) ?? []).length === 3 &&
      ics.includes('TRIGGER:-P1DT15H'),
    icsName ?? 'no file',
  );
  const registeredA = await (await a.sw()).evaluate(() => chrome.scripting.getRegisteredContentScripts());
  check('no content script is registered while auto-detect is off', registeredA.length === 0);
  await popup.close();

  // The real popup is capped at 600px tall and scrolls; for the README the same
  // page is rendered in a tab at popup width so the whole list fits in one image.
  const listTab = await a.browser.newPage();
  await listTab.setViewport({ width: 380, height: 600, deviceScaleFactor: 2 });
  await listTab.goto(`chrome-extension://${a.extId}/popup.html`);
  await listTab.waitForSelector('#active .card');
  await listTab.$eval('#history-box', (d) => (d.open = true));
  for (const mode of ['light', 'dark']) {
    await listTab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode }]);
    await settle();
    await listTab.screenshot({ path: path.join(shots, mode === 'light' ? 'popup-list.png' : 'popup-list-dark.png'), fullPage: true });
  }
  await listTab.close();

  // ---- Alarms come back after the service worker restarts from storage
  await (await a.sw()).evaluate(async () => {
    await chrome.alarms.clearAll();
  });
  await a.browser.close();
  a = await launch(dist, path.join(tmp, 'profile-a'));
  const rebuilt = await waitFor(async () => {
    const got = await reminderAlarms(a);
    return got.length >= expectedAlarms.length ? got : null;
  });
  check('after a browser restart with alarms wiped, reminders are rebuilt from storage', Array.isArray(rebuilt) && expectedAlarms.every((e) => rebuilt.some((x) => x.name === e.name)), `${rebuilt?.length ?? 0} alarms`);
  await a.browser.close();
  a = null;

  // ================================================================ B: auto-detect (permission granted up front, see header)
  const distB = path.join(tmp, 'dist-granted');
  await cp(dist, distB, { recursive: true });
  const manifestB = JSON.parse(await readFile(path.join(distB, 'manifest.json'), 'utf8'));
  manifestB.host_permissions = ['<all_urls>'];
  delete manifestB.optional_host_permissions;
  await writeFile(path.join(distB, 'manifest.json'), JSON.stringify(manifestB, null, 2));
  b = await launch(distB, path.join(tmp, 'profile-b'));

  const pageB = await b.browser.newPage();
  await pageB.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
  await pageB.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await pageB.goto(site('brindlecast'), { waitUntil: 'domcontentloaded' });
  await settle(1500);
  check('no prompt before opting in', !(await pageB.$('#trial-clock-prompt')));

  await pageB.goto(`chrome-extension://${b.extId}/options.html`);
  await pageB.waitForSelector('#auto');
  check('auto-detect is off by default', !(await pageB.$eval('#auto', (e) => e.checked)));
  await pageB.click('#auto');
  await pageB.waitForFunction(() => /^On\./.test(document.getElementById('auto-status').textContent), { timeout: TIMEOUT });
  const registered = await waitFor(async () => {
    const got = await (await b.sw()).evaluate(() => chrome.scripting.getRegisteredContentScripts());
    return got.length ? got : null;
  });
  check('turning auto-detect on registers the detection script on http(s) pages', registered?.[0]?.id === 'trial-clock-detect', JSON.stringify(registered?.[0]?.matches));

  const promptSel = '#trial-clock-prompt';
  const promptText = () => pageB.evaluate(() => document.getElementById('trial-clock-prompt')?.shadowRoot?.querySelector('.title')?.textContent ?? null);
  const noPromptAfter = async (ms) => {
    await settle(ms);
    return !(await pageB.$(promptSel));
  };

  await pageB.goto(site('brindlecast'), { waitUntil: 'domcontentloaded' });
  await pageB.waitForSelector(promptSel, { timeout: TIMEOUT });
  await settle(500);
  const text = await promptText();
  check('Brindlecast: on-page prompt names the offer', text === 'Looks like a 7-day free trial, then $9.99/mo.', text);
  await pageB.screenshot({ path: path.join(shots, 'prompt.png') });
  const cardBox = await pageB.evaluate(() => {
    const r = document.getElementById('trial-clock-prompt').shadowRoot.querySelector('.card').getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
  await pageB.screenshot({ path: path.join(shots, 'prompt-card.png'), clip: { x: cardBox.x - 24, y: cardBox.y - 24, width: cardBox.width + 40, height: cardBox.height + 40 } });

  await (await pageB.$(`${promptSel} >>> .primary`)).click();
  const draftTarget = await b.browser.waitForTarget((t) => t.type() === 'page' && t.url() === `chrome-extension://${b.extId}/popup.html?draft=1`, { timeout: TIMEOUT });
  const draftPage = await draftTarget.asPage();
  await draftPage.waitForFunction(() => !document.getElementById('form-view').hidden, { timeout: TIMEOUT });
  f = await formValues(draftPage);
  check(
    '"Remind me" opens the confirm form pre-filled, with the manage URL taken from the tab',
    f.service === 'Brindlecast' && f.durationCount === '7' && f.priceAmount === '9.99' && f.chargeDate === iso(plusDays(7)) && f.manageUrl === `http://brindlecast.test:${PORT}`,
    JSON.stringify(f),
  );
  check('prompt is removed after clicking', !(await pageB.$(promptSel)));
  const closed = new Promise((r) => draftPage.once('close', r));
  await draftPage.click('#save');
  await Promise.race([closed, settle(5000)]);
  const savedB = await storedTrials(b);
  const alarmsB = await waitFor(async () => {
    const got = await reminderAlarms(b);
    return got.length ? got : null;
  });
  check('saving from the prompt window stores the trial and schedules alarms', savedB.length === 1 && savedB[0].site === 'brindlecast.test' && (alarmsB?.length ?? 0) >= 1, `${savedB.length} trial, ${alarmsB?.length ?? 0} alarms`);

  await pageB.goto(site('brindlecast'), { waitUntil: 'domcontentloaded' });
  check('no prompt on a site that is already tracked', await noPromptAfter(3000));

  await pageB.goto(site('tumbleweed'), { waitUntil: 'domcontentloaded' });
  check('no prompt on a shop page full of look-alikes (waited through all retries)', await noPromptAfter(7500));

  await pageB.goto(site('hollowpine'), { waitUntil: 'domcontentloaded' });
  await pageB.waitForSelector(promptSel, { timeout: TIMEOUT });
  check('Hollowpine: prompt appears', (await promptText()) === 'Looks like a 1-month free trial, then €4.99/mo.', await promptText());
  await (await pageB.$(`${promptSel} >>> .link`)).click();
  const never = await waitFor(async () => {
    const got = await (await b.sw()).evaluate(async () => (await chrome.storage.sync.get('settings')).settings?.neverAsk ?? []);
    return got.includes('hollowpine.test') ? got : null;
  });
  check('"Never on this site" adds the hostname to the never-ask list', Array.isArray(never), JSON.stringify(never));
  await pageB.reload({ waitUntil: 'domcontentloaded' });
  check('no prompt after "Never on this site"', await noPromptAfter(3000));

  await pageB.goto(site('fernwick'), { waitUntil: 'domcontentloaded' });
  await pageB.waitForSelector(promptSel, { timeout: TIMEOUT });
  check('Fernwick: prompt appears for the multi-plan page', /^Looks like a 14-day free trial/.test(await promptText()), await promptText());
  await (await pageB.$(`${promptSel} >>> .secondary`)).click();
  await pageB.reload({ waitUntil: 'domcontentloaded' });
  check('"Not now" snoozes the site for this browser session', await noPromptAfter(3000));

  // ---- Options page screenshot, then turn auto-detect off
  await pageB.goto(`chrome-extension://${b.extId}/options.html`);
  await pageB.waitForSelector('#never li');
  await pageB.setViewport({ width: 800, height: 900, deviceScaleFactor: 2 });
  await pageB.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await settle();
  await pageB.screenshot({ path: path.join(shots, 'options.png'), fullPage: true });
  await pageB.click('#auto');
  await pageB.waitForFunction(() => /^Off\./.test(document.getElementById('auto-status').textContent), { timeout: TIMEOUT });
  const after = await waitFor(async () => {
    const got = await (await b.sw()).evaluate(() => chrome.scripting.getRegisteredContentScripts());
    return got.length === 0 ? 'none' : null;
  });
  check('turning auto-detect off unregisters the script', after === 'none');
} catch (err) {
  check('e2e run completed without exceptions', false, err?.stack ?? String(err));
} finally {
  await a?.browser.close().catch(() => {});
  await b?.browser.close().catch(() => {});
  server.close();
  await rm(tmp, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
