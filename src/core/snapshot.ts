// What the page collector hands to the detector. Built in the page by
// src/content/collect.ts, consumed here in pure code so it can be unit tested.

export type Region = 'main' | 'header' | 'nav' | 'footer' | 'aside' | 'dialog';

export interface Block {
  /** Visible text of one block-level element (heading, paragraph, list item, button, …). */
  text: string;
  /** Prominence, see blockWeight(). */
  weight: number;
  /** A button or button-styled link. */
  cta: boolean;
  region: Region;
}

export interface PageSnapshot {
  url: string;
  title: string;
  /** <meta property="og:site_name"> */
  siteName?: string;
  /** <meta name="application-name"> */
  appName?: string;
  blocks: Block[];
}

export interface BlockTraits {
  tag: string;
  fontSizePx: number;
  bold: boolean;
  cta: boolean;
  region: Region;
}

/**
 * Prominence of a block. Headings and large text score highest, buttons next,
 * body copy 0, and anything in the footer or nav is pushed down because that's
 * where "30-day money-back guarantee" boilerplate lives.
 */
export function blockWeight(t: BlockTraits): number {
  let w = 0;
  const tag = t.tag.toLowerCase();
  if (tag === 'h1') w += 4;
  else if (tag === 'h2') w += 3;
  else if (tag === 'h3') w += 2;
  else if (/^h[4-6]$/.test(tag)) w += 1;
  if (t.fontSizePx >= 28) w += 2;
  else if (t.fontSizePx >= 20) w += 1;
  if (t.bold && w === 0) w += 0.5;
  if (t.cta) w += 2;
  if (t.region === 'footer' || t.region === 'nav') w -= 3;
  else if (t.region === 'aside') w -= 1;
  return Math.min(w, 6);
}
