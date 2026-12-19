// Auto-detect content script. Only registered after the user turns on
// auto-detect in the options and Chrome grants the optional host permission.
//
// On each page it first asks the service worker whether prompting is allowed
// here (auto-detect on, site not on the "never ask" list, not snoozed, not
// already tracked), and only then reads the page. If it finds a confident
// trial offer it shows a small card in the corner. The page text never leaves
// this tab: only the parsed offer goes to the extension when you click
// "Remind me".
import { AUTO_PROMPT_MIN_SCORE, detectOffers } from '../core/detect';
import type { Candidate } from '../core/detect';
import { describeTrial, formatPrice } from '../core/format';
import { guessServiceName, siteKey } from '../core/site';
import { send } from '../shared/ext';
import { PROMPT_HOST_ID, collectSnapshot } from './collect';

const RETRY_DELAYS_MS = [0, 2500, 6000]; // single-page apps often render the offer late

const CSS = `
:host { all: initial; }
.card {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  width: 320px; box-sizing: border-box; padding: 14px 14px 12px;
  font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: #1c1917; background: #ffffff; border: 1px solid #d6d3d1; border-radius: 12px;
  box-shadow: 0 8px 28px rgba(28, 25, 23, 0.18);
  animation: in 160ms ease-out;
}
@media (prefers-color-scheme: dark) {
  .card { color: #f5f5f4; background: #1c1917; border-color: #44403c; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.5); }
  .muted { color: #a8a29e !important; }
  .secondary { color: #f5f5f4 !important; border-color: #57534e !important; }
  .secondary:hover { background: #292524 !important; }
  .close:hover { background: #292524 !important; }
}
@media (prefers-reduced-motion: reduce) { .card { animation: none; } }
@keyframes in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.head { display: flex; align-items: flex-start; gap: 10px; }
.logo { flex: none; width: 28px; height: 28px; }
.title { margin: 0; font-size: 14px; font-weight: 600; }
.muted { margin: 2px 0 0; color: #57534e; font-size: 13px; }
.close {
  margin-left: auto; flex: none; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: inherit; font-size: 18px; line-height: 1; cursor: pointer;
}
.close:hover { background: #f5f5f4; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
button.primary, button.secondary {
  height: 32px; padding: 0 12px; border-radius: 8px; font: 600 13px/1 inherit; font-family: inherit; cursor: pointer;
}
button.primary { color: #ffffff; background: #0f766e; border: 1px solid #0f766e; }
button.primary:hover { background: #115e59; }
button.secondary { color: #1c1917; background: transparent; border: 1px solid #d6d3d1; }
button.secondary:hover { background: #f5f5f4; }
button.link { margin-left: auto; padding: 0; border: 0; background: none; color: inherit; opacity: 0.75; font: 13px inherit; font-family: inherit; text-decoration: underline; cursor: pointer; }
button:focus-visible { outline: 2px solid #14b8a6; outline-offset: 2px; }
`;

const LOGO = `<svg class="logo" viewBox="0 0 128 128" aria-hidden="true"><rect x="4" y="4" width="120" height="120" rx="28" fill="#0f766e"/><circle cx="64" cy="68" r="38" fill="none" stroke="#fff" stroke-width="10"/><path d="M64 46v24l14 10" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="96" cy="30" r="12" fill="#f59e0b"/></svg>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

function headline(c: Candidate): string {
  return `Looks like a ${describeTrial(c.duration)}${c.price ? `, then ${formatPrice(c.price)}` : ''}.`;
}

function show(top: Candidate, candidates: Candidate[], service: string, site: string): void {
  if (document.getElementById(PROMPT_HOST_ID)) return;
  const host = el('div', { id: PROMPT_HOST_ID });
  const root = host.attachShadow({ mode: 'open' });
  const style = el('style');
  style.textContent = CSS;
  const card = el('div', { class: 'card', role: 'region', 'aria-label': 'Trial Clock' });
  const head = el('div', { class: 'head' });
  const logo = el('span');
  logo.innerHTML = LOGO; // static markup defined above, no page data
  const text = el('div');
  text.append(el('p', { class: 'title' }, headline(top)), el('p', { class: 'muted' }, 'Want a reminder before it bills? Nothing is saved until you confirm.'));
  const close = el('button', { class: 'close', type: 'button', 'aria-label': 'Not now' }, '×');
  head.append(logo.firstElementChild!, text, close);

  const remind = el('button', { class: 'primary', type: 'button' }, 'Remind me');
  const later = el('button', { class: 'secondary', type: 'button' }, 'Not now');
  const never = el('button', { class: 'link', type: 'button' }, 'Never on this site');
  const actions = el('div', { class: 'actions' });
  actions.append(remind, later, never);
  card.append(head, actions);
  root.append(style, card);

  const dismiss = () => host.remove();
  const snooze = () => {
    void send({ type: 'snooze-site', site }).catch(() => undefined);
    dismiss();
  };
  remind.addEventListener('click', () => {
    void send({ type: 'open-draft', service, candidates }).catch(() => undefined);
    dismiss();
  });
  later.addEventListener('click', snooze);
  close.addEventListener('click', snooze);
  never.addEventListener('click', () => {
    void send({ type: 'never-ask', site }).catch(() => undefined);
    dismiss();
  });
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') snooze();
  });
  (document.body ?? document.documentElement).append(host);
}

async function main(): Promise<void> {
  if (window.top !== window || document.contentType !== 'text/html') return;
  const site = siteKey(location.href);
  const answer = await send({ type: 'should-prompt', site }).catch(() => ({ prompt: false }));
  if (!answer?.prompt) return;
  for (const delay of RETRY_DELAYS_MS) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const snapshot = collectSnapshot(document);
    const candidates = detectOffers(snapshot.blocks);
    const top = candidates[0];
    if (top && top.score >= AUTO_PROMPT_MIN_SCORE) {
      const service = guessServiceName({ hostname: location.hostname, title: snapshot.title, siteName: snapshot.siteName, appName: snapshot.appName });
      show(top, candidates.slice(0, 5), service, site);
      return;
    }
  }
}

void main();
