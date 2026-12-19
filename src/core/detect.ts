// Page-level detection: runs the text parser over every block of a page
// snapshot and ranks what it finds, so the offer next to the big "Start your
// free trial" button beats the one in the FAQ or the footer.
import { findPrices, mentionsNoCard, parseOffers } from './parse';
import type { Block } from './snapshot';
import type { Duration, Price } from './types';

export interface Candidate {
  duration: Duration;
  price?: Price;
  /** The trial phrase as it appeared on the page. */
  phrase: string;
  /** The sentence around it, for the popup to show where the numbers came from. */
  snippet: string;
  score: number;
  /** "No credit card required" appears next to it, so it may not bill at all. */
  noCardRequired: boolean;
  blockIndex: number;
}

/** The on-page prompt only appears at or above this score (see README.md#how-detection-works). */
export const AUTO_PROMPT_MIN_SCORE = 4;

const CTA_WORDS = /\b(?:start|try|begin|claim|get|activate|redeem|sign\s?up|subscribe|join|continue|free|trial)\b/i;
// Pricing cards often have a name, price, blurb and button each; 12 blocks covers three cards.
const PRICE_LOOKAHEAD = 12;

function ctaNearby(blocks: Block[], i: number): boolean {
  for (let j = Math.max(0, i - 3); j <= Math.min(blocks.length - 1, i + 3); j++) {
    const b = blocks[j]!;
    if (b.cta && CTA_WORDS.test(b.text)) return true;
  }
  return false;
}

function priceKey(p: Price | undefined): string {
  return p ? `${p.cents}${p.currency}${p.period ?? ''}` : '-';
}

/**
 * Prices in the blocks around block i, for when the trial line itself has no
 * price ("Every plan starts with a 14-day free trial" above the plan cards).
 * Closest block first, blocks after before blocks before; up to 3 distinct.
 */
function nearbyPrices(blocks: Block[], i: number): Price[] {
  const order: number[] = [];
  for (let d = 1; d <= PRICE_LOOKAHEAD; d++) {
    order.push(i + d);
    if (d === 1) order.push(i - 1);
  }
  const out: Price[] = [];
  for (const j of order) {
    const b = blocks[j];
    if (!b || b.region === 'footer' || b.region === 'nav') continue;
    const best = findPrices(b.text)
      .filter((p) => p.score >= 2)
      .sort((a, b2) => b2.score - a.score)[0];
    if (best && !out.some((p) => priceKey(p) === priceKey(best.price))) out.push(best.price);
    if (out.length === 3) break;
  }
  return out;
}

function context(blocks: Block[], i: number): string {
  return blocks
    .slice(Math.max(0, i - 2), i + 3)
    .map((b) => b.text)
    .join(' ');
}

/** Ranked, de-duplicated trial offers on the page. Empty when there are none. */
export function detectOffers(blocks: Block[]): Candidate[] {
  const raw: Candidate[] = [];
  blocks.forEach((block, i) => {
    for (const offer of parseOffers(block.text)) {
      const cta = ctaNearby(blocks, i);
      const base = (offer.explicit ? 3 : 2) + block.weight + (cta ? 2 : 0);
      const noCardRequired = mentionsNoCard(context(blocks, i));
      const make = (price: Price | undefined, penalty: number): Candidate => {
        const c: Candidate = {
          duration: offer.duration,
          phrase: offer.phrase,
          snippet: offer.snippet,
          score: base + (price ? 1 : 0) - penalty,
          noCardRequired,
          blockIndex: i,
        };
        if (price) c.price = price;
        return c;
      };
      if (offer.price) {
        raw.push(make(offer.price, 0));
      } else {
        const near = nearbyPrices(blocks, i);
        if (near.length === 0) raw.push(make(undefined, 0));
        near.forEach((p, k) => raw.push(make(p, k === 0 ? 0 : 1)));
      }
    }
  });

  // The same offer usually appears several times (hero, plan card, FAQ). Keep
  // the most prominent copy, nudged up a little for each repeat. A copy with a
  // price absorbs a copy of the same duration without one.
  const merged = new Map<string, { c: Candidate; repeats: number }>();
  const durKey = (c: Candidate) => `${c.duration.count}${c.duration.unit}`;
  for (const c of raw.sort((a, b) => b.score - a.score || a.blockIndex - b.blockIndex)) {
    const key = `${durKey(c)}|${priceKey(c.price)}`;
    const hit = merged.get(key);
    if (hit) {
      hit.repeats++;
      continue;
    }
    if (!c.price) {
      const priced = [...merged.values()].find((m) => durKey(m.c) === durKey(c) && m.c.price);
      if (priced) {
        priced.repeats++;
        priced.c.score = Math.max(priced.c.score, c.score + 1);
        continue;
      }
    }
    merged.set(key, { c: { ...c }, repeats: 0 });
  }
  return [...merged.values()]
    .map(({ c, repeats }) => ({ ...c, score: c.score + Math.min(repeats, 3) * 0.5 }))
    .sort((a, b) => b.score - a.score || a.blockIndex - b.blockIndex);
}
