// Chrome Web Store images. Loads dist/ as an unpacked extension in Chrome for
// Testing, drives the real popup, prompt and options page on the fixture sites
// for invented services (e2e/fixtures/), and frames the captures at the store's
// sizes (screenshots 1280x800, small promo tile 440x280, marquee 1400x560).
// Writes docs/store/.
//
//   npm run store-images
//
// As in e2e/run.mjs, the on-page prompt and options captures come from a copy
// of dist/ whose manifest grants <all_urls> up front, because headless Chrome
// can't click "Allow" on the optional-permission dialog. The UI is unchanged.
import puppeteer from 'puppeteer';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROME_ARGS, startFixtureServer } from './fixtures.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const out = path.join(root, 'docs', 'store');
const TIMEOUT = 20_000;

// Screenshot frame: a caption band on top, the capture below. Pages are zoomed
// a little so 14-16px text stays readable at store size, and the popup is
// drawn at the same zoom so the two stay in proportion.
const W = 1280;
const H = 800;
const BAND = 88;
const ZOOM = 1.15;
const VIEW = { width: Math.round(W / ZOOM), height: Math.round((H - BAND) / ZOOM), deviceScaleFactor: 2 * ZOOM };
const POPUP_W = 380; // CSS px, from popup.css

const icon = `data:image/svg+xml;base64,${(await readFile(path.join(root, 'assets', 'icon.svg'))).toString('base64')}`;
const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
// Teal from the icon, with its amber dot as the accent.
const BAND_BG = 'linear-gradient(100deg, #0b5e58 0%, #0f766e 55%, #138a80 100%)';
const TILE_BG = 'linear-gradient(135deg, #14b8a6 0%, #0f766e 55%, #0b5049 100%)';
const ACCENT = '#fbbf24';

const settle = (ms = 600) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysFromNow = (n) => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

await mkdir(out, { recursive: true });
const { server, site } = await startFixtureServer();
const tmp = await mkdtemp(path.join(tmpdir(), 'trial-clock-store-'));

async function launch(extPath, profile) {
  const browser = await puppeteer.launch({ headless: process.env.E2E_HEADFUL ? false : true, enableExtensions: [extPath], pipe: true, userDataDir: profile, args: CHROME_ARGS });
  const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'), { timeout: TIMEOUT });
  const extId = new URL(sw.url()).host;
  return { browser, extId };
}

const dataUrl = (b64) => `data:image/png;base64,${b64}`;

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

/** A tight, high-resolution crop of one element, for the promo tiles. */
async function crop(page, selector, padding, scale = 3, shadow = null) {
  const vp = page.viewport();
  await page.setViewport({ ...vp, deviceScaleFactor: scale });
  await settle();
  const clip = await page.evaluate(
    (selector, padding, shadow) => {
      const scope = shadow ? document.getElementById(shadow).shadowRoot : document;
      const r = scope.querySelector(selector).getBoundingClientRect();
      return { x: r.left - padding + window.scrollX, y: r.top - padding + window.scrollY, width: r.width + 2 * padding, height: r.height + 2 * padding };
    },
    selector,
    padding,
    shadow,
  );
  const b64 = await page.screenshot({ encoding: 'base64', clip });
  await page.setViewport(vp);
  return { src: dataUrl(b64), width: clip.width, height: clip.height };
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const BASE_CSS = `* { box-sizing: border-box; } html, body { margin: 0; overflow: hidden; font-family: ${FONT}; }`;

function band(title, sub) {
  return `<div class="band"><img src="${icon}" alt=""><div class="text"><div class="title">${esc(title)}</div><div class="sub">${esc(sub)}</div></div><div class="name">Trial Clock</div></div>`;
}

const FRAME_CSS = `${BASE_CSS}
  html, body { width: ${W}px; height: ${H}px; background: #fff; }
  .band { height: ${BAND}px; display: flex; align-items: center; gap: 20px; padding: 0 36px; background: ${BAND_BG}; color: #fff;
    position: relative; z-index: 2; box-shadow: 0 1px 0 rgba(0,0,0,.08), 0 4px 14px rgba(4,47,46,.22); }
  .band img { width: 48px; height: 48px; flex: none; filter: drop-shadow(0 2px 4px rgba(0,0,0,.2)); }
  .text { flex: 1; min-width: 0; }
  .title { font-size: 27px; font-weight: 650; letter-spacing: -0.2px; line-height: 1.15; }
  .sub { font-size: 16px; opacity: .9; margin-top: 4px; line-height: 1.3; }
  .name { font-size: 15px; font-weight: 600; opacity: .85; white-space: nowrap; }
  .stage { position: relative; width: ${W}px; height: ${H - BAND}px; overflow: hidden; }
  .page { display: block; width: ${W}px; height: ${H - BAND}px; object-fit: cover; object-position: top left; }
  .popup { position: absolute; top: 0; right: 40px; border-radius: 0 0 10px 10px; overflow: hidden; background: #fff;
    box-shadow: 0 0 0 1px rgba(0,0,0,.12), 0 14px 40px rgba(0,0,0,.28); }
  .popup img { display: block; }`;

/** A full-width capture under the caption band. */
function pageFrame(img, title, sub) {
  return `<!doctype html><html><head><style>${FRAME_CSS}</style></head><body>${band(title, sub)}<div class="stage"><img class="page" src="${img}" alt=""></div></body></html>`;
}

/**
 * The popup where Chrome draws it: hanging from the top right, over the page
 * it was opened on. Drawn at the page's zoom, cropped at the frame bottom if
 * it is taller than the stage (the real popup scrolls there too).
 */
function popupFrame(pageImg, popup, title, sub, pageWidth = W) {
  const w = Math.round(popup.width * ZOOM);
  const h = Math.round(popup.height * ZOOM);
  const shown = Math.min(h, H - BAND - 16);
  return `<!doctype html><html><head><style>${FRAME_CSS}</style></head><body>${band(title, sub)}
    <div class="stage" style="background:#f3f6f4"><img class="page" src="${pageImg}" alt="" style="width:${pageWidth}px">
      <div class="popup" style="width:${w}px;height:${shown}px"><img src="${popup.src}" alt="" style="width:${w}px;height:${h}px"></div>
    </div></body></html>`;
}

function cardImg(c, width) {
  return `<img src="${c.src}" alt="" style="display:block;width:${width}px;height:${Math.round((c.height * width) / c.width)}px">`;
}

function promoHtml(card) {
  return `<!doctype html><html><head><style>${BASE_CSS}
    html, body { width: 440px; height: 280px; }
    body { background: ${TILE_BG}; color: #fff; padding: 0 24px; display: flex; flex-direction: column; justify-content: center; }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand img { width: 56px; height: 56px; filter: drop-shadow(0 3px 6px rgba(0,0,0,.25)); }
    h1 { margin: 0; font-size: 34px; font-weight: 750; letter-spacing: -0.6px; line-height: 1; }
    p { margin: 6px 0 0; font-size: 16px; line-height: 1.25; opacity: .95; }
    .card { margin-top: 22px; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 30px rgba(2,30,28,.4); width: 392px; }
  </style></head><body>
    <div class="brand"><img src="${icon}" alt=""><div><h1>Trial Clock</h1><p>Cancel free trials before they bill.</p></div></div>
    <div class="card">${cardImg(card, 392)}</div>
  </body></html>`;
}

function marqueeHtml(prompt, cards) {
  return `<!doctype html><html><head><style>${BASE_CSS}
    html, body { width: 1400px; height: 560px; }
    body { background: ${TILE_BG}; color: #fff; position: relative; }
    .copy { position: absolute; left: 72px; top: 0; bottom: 0; width: 560px; display: flex; flex-direction: column; justify-content: center; }
    .brand { display: flex; align-items: center; gap: 18px; }
    .brand img { width: 76px; height: 76px; filter: drop-shadow(0 3px 8px rgba(0,0,0,.25)); }
    h1 { margin: 0; font-size: 52px; font-weight: 750; letter-spacing: -1px; }
    .tag { margin: 24px 0 20px; font-size: 27px; line-height: 1.3; font-weight: 500; }
    ul { margin: 0; padding: 0; list-style: none; font-size: 19px; line-height: 1.4; }
    li { padding-left: 26px; position: relative; margin: 8px 0; }
    li::before { content: ""; position: absolute; left: 4px; top: 9px; width: 9px; height: 9px; border-radius: 50%; background: ${ACCENT}; }
    .card { position: absolute; border-radius: 14px; overflow: hidden; box-shadow: 0 16px 40px rgba(2,30,28,.45); }
    .cards { right: 72px; top: 56px; background: #fff; }
    .prompt { right: 300px; bottom: 44px; border-radius: 14px; }
  </style></head><body>
    <div class="copy">
      <div class="brand"><img src="${icon}" alt=""><h1>Trial Clock</h1></div>
      <div class="tag">Catch the free trial on the sign-up page. Get reminded before it bills.</div>
      <ul>
        <li>Reads the trial length and price off the page</li>
        <li>Reminders 2 days before, 1 day before and on the day</li>
        <li>No network requests, no site access by default</li>
      </ul>
    </div>
    <div class="card cards">${cardImg(cards, 400)}</div>
    <div class="card prompt">${cardImg(prompt, 380)}</div>
  </body></html>`;
}

async function render(browser, html, width, height, file) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await page.screenshot({ path: path.join(out, file), type: 'png' });
  await page.close();
  console.log(`wrote docs/store/${file}`);
}

const browsers = [];
try {
  // One session with auto-detect on (permission granted up front, see header).
  // The form captures come from the confirm window that "Remind me" opens: it
  // is the same popup.html as the toolbar popup, filled by the same code, but
  // it is a normal page, so it can be rendered at a high pixel ratio (Chrome
  // refuses viewport emulation for toolbar popups).
  const distB = path.join(tmp, 'dist-granted');
  await cp(dist, distB, { recursive: true });
  const manifest = JSON.parse(await readFile(path.join(distB, 'manifest.json'), 'utf8'));
  manifest.host_permissions = ['<all_urls>'];
  delete manifest.optional_host_permissions;
  await writeFile(path.join(distB, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const b = await launch(distB, path.join(tmp, 'b'));
  browsers.push(b.browser);
  const { browser, extId } = b;
  const raw = {};

  const pb = await browser.newPage();
  await pb.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await pb.setViewport({ width: W, height: H - BAND, deviceScaleFactor: 2 });
  await pb.goto(`chrome-extension://${extId}/options.html`);
  await pb.waitForSelector('#auto');
  await pb.click('#auto');
  await pb.waitForFunction(() => /^On\./.test(document.getElementById('auto-status').textContent), { timeout: TIMEOUT });
  await settle(800);
  await pb.setViewport(VIEW);

  const promptSel = '#trial-clock-prompt';
  const showPrompt = (on) => pb.evaluate((on) => (document.getElementById('trial-clock-prompt').style.display = on ? '' : 'none'), on);

  /** Visits a fixture, waits for the prompt, captures the page without it, and clicks "Remind me". Returns the confirm window. */
  async function remindFrom(name, { promptShot = false, view = VIEW } = {}) {
    await pb.bringToFront();
    await pb.setViewport(view);
    await pb.goto(site(name), { waitUntil: 'domcontentloaded' });
    await pb.waitForSelector(promptSel, { timeout: TIMEOUT });
    await settle(800);
    const shots = {};
    if (promptShot) {
      shots.prompt = dataUrl(await pb.screenshot({ encoding: 'base64' }));
      shots.promptCrop = await crop(pb, '.card', 0, 3, 'trial-clock-prompt');
    }
    await showPrompt(false);
    await settle(200);
    shots.page = dataUrl(await pb.screenshot({ encoding: 'base64' }));
    await showPrompt(true);
    await (await pb.$(`${promptSel} >>> .primary`)).click();
    const t = await browser.waitForTarget((t) => t.type() === 'page' && t.url() === `chrome-extension://${extId}/popup.html?draft=1`, { timeout: TIMEOUT });
    const win = await t.asPage();
    await win.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await win.setViewport({ width: POPUP_W, height: 600, deviceScaleFactor: 2 * ZOOM });
    await win.waitForFunction(() => !document.getElementById('form-view').hidden, { timeout: TIMEOUT });
    return { win, ...shots };
  }

  async function formShot(win) {
    await win.evaluate(() => document.activeElement?.blur());
    await settle();
    const height = await win.evaluate(() => document.documentElement.scrollHeight);
    await win.setViewport({ width: POPUP_W, height, deviceScaleFactor: 2 * ZOOM });
    await settle(300);
    return { src: dataUrl(await win.screenshot({ encoding: 'base64' })), width: POPUP_W, height };
  }

  async function saveAndClose(win) {
    const closed = new Promise((r) => win.once('close', r));
    await win.click('#save');
    await Promise.race([closed, settle(5000)]);
  }

  // Fernwick: the plan picker. Closed without saving so the list stays short.
  // Laid out narrower so the page isn't hidden behind the popup.
  const narrow = { ...VIEW, width: Math.round((W - Math.round(POPUP_W * ZOOM) - 80) / ZOOM) };
  let r = await remindFrom('fernwick', { view: narrow });
  raw.fernwickPage = r.page;
  await r.win.select('#choice', '1');
  raw.fernwickPopup = await formShot(r.win);
  await r.win.close();

  // Brindlecast: the on-page prompt, then the pre-filled form, saved.
  r = await remindFrom('brindlecast', { promptShot: true });
  raw.prompt = r.prompt;
  raw.brindlePage = r.page;
  const promptCrop = r.promptCrop;
  raw.formPopup = await formShot(r.win);
  await saveAndClose(r.win);

  // Hollowpine (euros), saved and then marked cancelled for the estimate.
  r = await remindFrom('hollowpine');
  await saveAndClose(r.win);

  // The list, in a tab at popup width: one trial added by hand, billing tomorrow.
  const tab = await browser.newPage();
  await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await tab.setViewport({ width: POPUP_W, height: 600, deviceScaleFactor: 2 * ZOOM });
  await tab.goto(`chrome-extension://${extId}/popup.html`);
  await tab.waitForSelector('#active .card');
  await tab.click('#add-manual');
  await tab.waitForFunction(() => !document.getElementById('form-view').hidden);
  await setInput(tab, '#service', 'Quarry Lane Press');
  await setInput(tab, '#durationCount', '7');
  await setInput(tab, '#startDate', daysFromNow(-6));
  await setInput(tab, '#priceAmount', '4.99');
  await tab.select('#period', 'week');
  await tab.click('#save');
  await tab.waitForFunction(() => !document.getElementById('list-view').hidden && document.querySelectorAll('#active .card').length === 3, { timeout: TIMEOUT });
  await tab.evaluate(() => {
    const card = [...document.querySelectorAll('#active .card')].find((c) => c.querySelector('.service').textContent === 'Hollowpine Cloud');
    card.querySelector('[data-action="cancelled"]').click();
  });
  await tab.waitForFunction(() => !document.getElementById('avoided').hidden, { timeout: TIMEOUT });
  await tab.$eval('#history-box', (d) => (d.open = true));
  raw.listPopup = await formShot(tab);
  await tab.setViewport({ width: POPUP_W, height: 800, deviceScaleFactor: 1 });
  await tab.evaluate(() => (document.getElementById('active-h').style.visibility = 'hidden'));
  const listCrop = await crop(tab, '#active', 12, 3);
  // The small tile is tiny, so it shows just the top of one card, near 1:1.
  await tab.evaluate(() => document.querySelector('#active .card .card-actions').remove());
  const urgentCard = await crop(tab, '#active .card', 8, 3);

  // Options, scrolled to the reminder settings, with auto-detect on.
  await pb.bringToFront();
  await pb.goto(`chrome-extension://${extId}/options.html`);
  await pb.setViewport({ width: Math.round(W / 1.05), height: Math.round((H - BAND) / 1.05), deviceScaleFactor: 2 * 1.05 });
  await pb.waitForSelector('#auto:checked');
  await pb.evaluate(() => window.scrollTo(0, document.getElementById('rem-h').closest('section').offsetTop - 16));
  await settle();
  raw.options = dataUrl(await pb.screenshot({ encoding: 'base64' }));

  // ------------------------------------------------ frames
  const rb = browser;
  await render(rb, pageFrame(raw.prompt, 'Catch the trial on the sign-up page', 'Optional auto-detect spots the offer and asks if you want a reminder. Off until you turn it on.'), W, H, '1-on-page-prompt.png');
  await render(rb, popupFrame(raw.brindlePage, raw.formPopup, 'Pre-filled from the page you’re on', 'Trial length, price after the trial and the first charge date. Check it, edit it, save it.'), W, H, '2-prefilled-form.png');
  await render(rb, popupFrame(raw.brindlePage, raw.listPopup, 'Reminded before it bills', 'Trials sorted by the next charge, with the cancel page one click away.'), W, H, '3-trial-list.png');
  await render(rb, popupFrame(raw.fernwickPage, raw.fernwickPopup, 'Several plans on one page? Pick yours', 'Each plan’s price is offered, and the charge date follows the trial length.', Math.round(narrow.width * ZOOM)), W, H, '4-plan-picker.png');
  await render(rb, pageFrame(raw.options, 'Private by design', 'No network requests. No access to any site unless you turn on auto-detect.'), W, H, '5-options.png');
  await render(rb, promoHtml(urgentCard), 440, 280, 'promo-small-440x280.png');
  await render(rb, marqueeHtml(promptCrop, listCrop), 1400, 560, 'promo-marquee-1400x560.png');
} finally {
  for (const b of browsers) await b.close().catch(() => {});
  server.close();
  await rm(tmp, { recursive: true, force: true });
}
