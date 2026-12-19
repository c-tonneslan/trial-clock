// Reads the visible text of a page into blocks for src/core/detect.ts.
// Runs in the page: injected by the popup when you click "Track a trial
// here", or by the auto-detect script if you turned that on. Nothing it
// reads is stored or sent anywhere; the snapshot only lives in memory until
// the popup or prompt has pre-filled the form.
import { blockWeight } from '../core/snapshot';
import type { Block, PageSnapshot, Region } from '../core/snapshot';

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'SELECT', 'TEXTAREA', 'CODE', 'PRE']);
const BLOCK_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'LI', 'BUTTON', 'LABEL', 'TD', 'TH', 'DT', 'DD', 'FIGCAPTION', 'BLOCKQUOTE', 'SUMMARY', 'LEGEND', 'CAPTION']);
const INLINE_DISPLAY = /^(inline|contents)$/;
const MAX_BLOCKS = 1500;
const MAX_CHARS = 60_000;
const MAX_BLOCK_CHARS = 600;
/** The prompt's own host, so the auto-detect script never reads its own UI. */
export const PROMPT_HOST_ID = 'trial-clock-prompt';

function isCta(el: Element): boolean {
  if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') return true;
  if (el.tagName === 'A') return /\b(?:btn|button|cta)\b/i.test(el.className.toString());
  return false;
}

function regionOf(el: Element): Region {
  if (el.closest('footer, [role="contentinfo"]')) return 'footer';
  if (el.closest('nav, [role="navigation"]')) return 'nav';
  if (el.closest('aside, [role="complementary"]')) return 'aside';
  if (el.closest('dialog, [role="dialog"]')) return 'dialog';
  if (el.closest('header, [role="banner"]')) return 'header';
  return 'main';
}

export function collectSnapshot(doc: Document = document): PageSnapshot {
  const view = doc.defaultView!;
  const blockCache = new WeakMap<Element, Element>();
  const styleOf = (el: Element) => view.getComputedStyle(el);

  // The nearest block-level ancestor that owns a text node.
  const blockOf = (start: Element): Element => {
    const hit = blockCache.get(start);
    if (hit) return hit;
    let el: Element = start;
    while (el.parentElement && el !== doc.body) {
      if (BLOCK_TAGS.has(el.tagName) || isCta(el) || !INLINE_DISPLAY.test(styleOf(el).display)) break;
      el = el.parentElement;
    }
    blockCache.set(start, el);
    return el;
  };

  const texts = new Map<Element, string[]>();
  const walker = doc.createTreeWalker(doc.body ?? doc.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (SKIP.has(el.tagName.toUpperCase()) || el.id === PROMPT_HOST_ID || el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_SKIP;
      }
      return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  let chars = 0;
  for (let n = walker.nextNode(); n && chars < MAX_CHARS && texts.size < MAX_BLOCKS; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!parent) continue;
    const owner = blockOf(parent);
    const list = texts.get(owner) ?? [];
    if (!list.length) texts.set(owner, list);
    list.push(n.nodeValue!);
    chars += n.nodeValue!.length;
  }

  const blocks: Block[] = [];
  for (const [el, parts] of texts) {
    const text = parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_BLOCK_CHARS);
    if (!text) continue;
    if (el.getClientRects().length === 0) continue; // display:none or detached
    const style = styleOf(el);
    if (style.visibility === 'hidden' || style.opacity === '0') continue;
    const cta = isCta(el);
    const region = regionOf(el);
    blocks.push({
      text,
      cta,
      region,
      weight: blockWeight({ tag: el.tagName, fontSizePx: parseFloat(style.fontSize) || 16, bold: Number(style.fontWeight) >= 600, cta, region }),
    });
  }
  // Submit inputs carry their label in an attribute, not a text node.
  for (const input of doc.querySelectorAll<HTMLInputElement>('input[type="submit"], input[type="button"]')) {
    if (input.value.trim() && input.getClientRects().length) {
      blocks.push({ text: input.value.trim().slice(0, MAX_BLOCK_CHARS), cta: true, region: regionOf(input), weight: 2 });
    }
  }

  const meta = (sel: string) => doc.querySelector<HTMLMetaElement>(sel)?.content?.trim() || undefined;
  const snapshot: PageSnapshot = { url: doc.location?.href ?? '', title: doc.title, blocks };
  const siteName = meta('meta[property="og:site_name"]');
  const appName = meta('meta[name="application-name"]');
  if (siteName) snapshot.siteName = siteName;
  if (appName) snapshot.appName = appName;
  return snapshot;
}
