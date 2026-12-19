// Finds free-trial offers in a piece of text: how long the trial lasts and,
// when the page says so, what it costs afterwards.
//
// The approach is deliberately narrow. A duration only counts when it is
// glued to trial language ("7-day free trial", "free for 1 month", "first 3
// months free"); a bare "30 days" never matches. Each match is then checked
// against its sentence for the phrasings that look like trials but aren't
// (free shipping, money-back guarantees, annual-billing discounts, clinical
// and legal trials). Prices are only taken when they come with a billing
// period or a "then"/"after trial" cue. See README.md#how-detection-works.
import type { Duration, Period, Price, Unit } from './types';

// ---------------------------------------------------------------- text helpers

/** Collapses whitespace and unifies dashes and apostrophes so the patterns stay readable. */
export function normalizeText(text: string): string {
  return text
    .replace(/[\u00a0\u2007\u2009\u202f\u200b]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  'twenty-one': 21,
  twenty: 20,
  thirty: 30,
  'forty-five': 45,
  sixty: 60,
  ninety: 90,
};

// Longest alternatives first so "twenty-one" wins over "twenty".
const NUM = String.raw`(\d{1,3}|a\s+(?:full|whole)|twenty-one|forty-five|thirteen|fourteen|fifteen|eleven|twelve|twenty|thirty|sixty|ninety|one|two|three|four|five|six|seven|eight|nine|ten|an|a)`;
const UNIT = String.raw`(days?|weeks?|wks?|months?|mths?|mos?|years?|yrs?)`;
const SEP = String.raw`(?:\s|-)?`;
const FREE = String.raw`(?:free|for\s+free|on\s+us|on\s+the\s+house|at\s+no\s+(?:extra\s+)?cost|for\s+(?:\$|€|£)\s?0(?:[.,]00)?)`;
const LEAD_IN = String.raw`(?:the\s+first\s+|your\s+first\s+|a\s+full\s+|a\s+whole\s+|up\s+to\s+)?`;

function parseCount(raw: string): number | null {
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (/^\d+$/.test(lower)) return Number(lower);
  if (/^a (?:full|whole)$/.test(lower)) return 1;
  return NUMBER_WORDS[lower] ?? null;
}

function parseUnit(raw: string): Unit | null {
  const u = raw.toLowerCase();
  if (u.startsWith('d')) return 'day';
  if (u.startsWith('w')) return 'week';
  if (u.startsWith('mo') || u.startsWith('mt')) return 'month';
  if (u.startsWith('y')) return 'year';
  return null;
}

const MAX_COUNT: Record<Unit, number> = { day: 366, week: 52, month: 24, year: 3 };

function makeDuration(countRaw: string | undefined, unitRaw: string | undefined): Duration | null {
  if (!countRaw || !unitRaw) return null;
  const count = parseCount(countRaw);
  const unit = parseUnit(unitRaw);
  if (count === null || unit === null || count < 1 || count > MAX_COUNT[unit]) return null;
  return { count, unit };
}

// ---------------------------------------------------------------- duration patterns

interface DurationPattern {
  name: string;
  re: RegExp;
  /** The pattern itself contains the word "trial". */
  explicit: boolean;
  /** Fixed count when the phrase has no number ("first month free"). */
  count?: number;
}

const PATTERNS: DurationPattern[] = [
  {
    // "7-day free trial", "30 day trial", "14-day risk-free trial", "1-month Premium trial"
    name: 'n-unit-trial',
    explicit: true,
    re: new RegExp(
      String.raw`\b${NUM}${SEP}${UNIT}\b(?:\s|-)+(?:(?:free|no-cost|no\s+cost|risk-free|risk\s+free|complimentary)(?:\s|-)+)?(?:[a-z+]{2,20}\s+)?(?:free\s+)?trial\b`,
      'gi',
    ),
  },
  {
    // "free trial for 14 days", "trial period of 30 days", "free trial (7 days)", "trial lasts 7 days"
    name: 'trial-for-n',
    explicit: true,
    re: new RegExp(
      String.raw`\b(?:free\s+)?trial(?:\s+period)?\s*(?:for|of|lasts|lasting|:|\(|-)\s*${LEAD_IN}${NUM}${SEP}${UNIT}\b`,
      'gi',
    ),
  },
  {
    // "free for 1 month", "try it free for 14 days", "for free for 30 days", "free for the first 3 months"
    name: 'free-for-n',
    explicit: false,
    re: new RegExp(String.raw`\b${FREE}\s+for\s+${LEAD_IN}${NUM}${SEP}${UNIT}\b`, 'gi'),
  },
  {
    // "$0 for 14 days", "€0.00 for the first month"
    name: 'zero-for-n',
    explicit: false,
    re: new RegExp(String.raw`(?:\$|€|£)\s?0(?:[.,]00)?\s+for\s+${LEAD_IN}${NUM}${SEP}${UNIT}\b`, 'gi'),
  },
  {
    // "30 days free", "first 3 months free", "2 months on us", "the first 30 days are free"
    name: 'n-unit-free',
    explicit: false,
    re: new RegExp(
      String.raw`\b(?:(?:the|your)\s+)?(?:first\s+)?${NUM}${SEP}${UNIT}\s+(?:(?:is|are)\s+)?(?:(?:totally|completely|absolutely|100%)\s+)?${FREE}(?![a-z-])`,
      'gi',
    ),
  },
  {
    // "3 free months", "a free month", "one free week"
    name: 'n-free-unit',
    explicit: false,
    re: new RegExp(String.raw`\b${NUM}\s+free\s+${UNIT}\b`, 'gi'),
  },
  {
    // "30 days of free access", "1 month of Premium for free", "14 days of Pro, free", "3 months of X at no cost"
    name: 'n-unit-of-free',
    explicit: false,
    re: new RegExp(
      String.raw`\b${NUM}${SEP}${UNIT}\s+of\s+(?:free\b|(?:[A-Za-z+]+\s+){0,2}[A-Za-z+]+,?\s+(?:for\s+free|free|at\s+no\s+(?:extra\s+)?cost|on\s+us)\b)`,
      'gi',
    ),
  },
  {
    // "Pay nothing for 30 days", "pay $0 for the first month"
    name: 'pay-nothing-for-n',
    explicit: false,
    re: new RegExp(String.raw`\bpay\s+(?:nothing|\$0|€0|£0)\s+for\s+${LEAD_IN}${NUM}${SEP}${UNIT}\b`, 'gi'),
  },
  {
    // "Start free — 7 days", "Free: 14 days"
    name: 'free-dash-n',
    explicit: false,
    re: new RegExp(String.raw`\bfree\s*(?:-|:|\()\s*${NUM}${SEP}${UNIT}\b`, 'gi'),
  },
  {
    // "your free week", "a free month" is n-free-unit; this covers the possessive form
    name: 'your-free-unit',
    explicit: false,
    count: 1,
    re: /\byour\s+free\s+(day|week|month|year)\b/gi,
  },
  {
    // "first month free", "your first week is free", "first month on us"
    name: 'first-unit-free',
    explicit: false,
    count: 1,
    re: new RegExp(String.raw`\b(?:your\s+|the\s+)?first\s+(day|week|month|year)\s+(?:(?:is|are)\s+)?${FREE}(?![a-z-])`, 'gi'),
  },
];

// ---------------------------------------------------------------- context checks

function isBoundary(text: string, i: number): boolean {
  return /[.!?]/.test(text[i]!) && (i + 1 >= text.length || text[i + 1] === ' ');
}

/** The sentence around [start, end). Splits on . ! ? followed by a space, so "$9.99" stays whole. */
export function sentenceAround(text: string, start: number, end: number): { text: string; offset: number } {
  let s = start;
  while (s > 0 && !isBoundary(text, s - 1)) s--;
  let e = Math.max(start, end - 1);
  while (e < text.length && !isBoundary(text, e)) e++;
  const raw = text.slice(s, Math.min(text.length, e + 1));
  const lead = raw.length - raw.trimStart().length;
  return { text: raw.trim(), offset: s + lead };
}

const MEDICAL_LEGAL = /\b(?:clinical|placebo|patients?|participants?|jury|jurors?|courtroom|court|lawyers?|attorneys?|defendants?|prosecut\w*|verdict|drug|vaccine|trial\s+and\s+error|trial\s+run)\b/i;
const NOT_A_TRIAL_AFTER = /^\s*(?:-\s*)?(?:shipping|returns?|delivery|exchanges?|cancellation|money-back|money\s+back|refunds?|guarantee|warranty|storage|parking|wi-?fi)\b/i;
// "trial separation", "trial run", "trial shift": not a subscription trial
const TRIAL_NOUN_AFTER = /^\s*(?:separation|run|balloon|basis|shift|lessons?|class(?:es)?)\b/i;
// "Earn 2 months free for every friend you refer"
const REFERRAL_AFTER = /^[^.!?]{0,30}\b(?:for\s+(?:every|each)\s+(?:friend|referral|person)|per\s+(?:friend|referral)|you\s+refer|referr?al)\b/i;
// A product you return for your money back: "100-day sleep trial … return it for a full refund"
// (physical returns only: a money-back guarantee next to a real trial is common on sign-up pages).
const RETURN_FOR_REFUND = /\b(?:return\s+it|send\s+it\s+back|ship\s+it\s+back|return\s+the\s+(?:product|item|mattress|device))\b/i;
const ENDED_AFTER = /^\s*(?:(?:has|had|have)\s+)?(?:ended|expired)\b/i;
// "our testers ran a 6-month trial of the shell", "after a 2-week trial": a trial
// that happened, not one on offer. Only applied when the match has no "free".
const EVENT_BEFORE = /\b(?:ran|run|running|conducted|completed|concluded|finished|underwent|held|during|after|following)\s+(?:a|an|the|our|their|its|this)\s+$/i;
const NON_TRIAL_SENTENCE = /\b(?:shipping|delivery|returns|exchanges|warranty|money-back|money\s+back|guarantee)\b/i;
const RISK_FREE_BEFORE = /\brisk[\s-]?$/i;
// "2 months free with annual billing", "when you pay yearly", "on annual plans"
const ANNUAL_DISCOUNT_AFTER = /^[\s,]*(?:[a-z]+\s+){0,3}?(?:with|when|if|on|for)\s+(?:you\s+)?(?:[a-z]+\s+){0,2}?(?:annual|annually|yearly|year-long|12-month|prepaid)\b/i;
// "Pay annually and get 2 months free", "annual plans include 2 months free"
const ANNUAL_DISCOUNT_BEFORE = /\b(?:annual|annually|yearly)\b[^.!?,]{0,30}$/i;

export interface DurationMatch {
  duration: Duration;
  start: number;
  end: number;
  text: string;
  pattern: string;
  /** "trial" appears in the match or its sentence. */
  explicit: boolean;
  /** Why a match was dropped; only set on rejected matches (for tests and the corpus report). */
  rejected?: string;
}

function rejectReason(text: string, m: DurationMatch, pattern: DurationPattern): string | null {
  const sentence = sentenceAround(text, m.start, m.end).text;
  const before = text.slice(Math.max(0, m.start - 40), m.start);
  const after = text.slice(m.end, m.end + 60);
  if (MEDICAL_LEGAL.test(sentence)) return 'medical or legal trial';
  if (ENDED_AFTER.test(after)) return 'trial already ended';
  if (pattern.name === 'n-unit-trial' && !/free|no[\s-]cost|complimentary/i.test(m.text) && EVENT_BEFORE.test(before)) return 'a trial that took place, not an offer';
  if (NOT_A_TRIAL_AFTER.test(after)) return 'free shipping/returns, not a trial';
  if (TRIAL_NOUN_AFTER.test(after)) return 'not a subscription trial';
  if (REFERRAL_AFTER.test(after)) return 'referral reward';
  if (RETURN_FOR_REFUND.test(text.slice(m.start, m.end + 120))) return 'return-for-refund period';
  if (!pattern.explicit) {
    if (RISK_FREE_BEFORE.test(before)) return 'risk-free (money-back) period';
    if (!/\btrial\b/i.test(sentence)) {
      if (NON_TRIAL_SENTENCE.test(sentence)) return 'shipping, returns or guarantee';
      if (pattern.name !== 'free-for-n' && pattern.name !== 'zero-for-n') {
        if (ANNUAL_DISCOUNT_AFTER.test(after)) return 'annual-billing discount';
        if (ANNUAL_DISCOUNT_BEFORE.test(before)) return 'annual-billing discount';
      }
    }
  }
  return null;
}

function findAllDurations(raw: string): DurationMatch[] {
  const text = normalizeText(raw);
  const found: DurationMatch[] = [];
  for (const p of PATTERNS) {
    p.re.lastIndex = 0;
    for (const m of text.matchAll(p.re)) {
      const duration = p.count !== undefined ? makeDuration(String(p.count), m[1]) : makeDuration(m[1], m[2]);
      if (!duration) continue;
      const start = m.index;
      const end = start + m[0].length;
      const match: DurationMatch = {
        duration,
        start,
        end,
        text: m[0],
        pattern: p.name,
        explicit: p.explicit || /\btrial\b/i.test(sentenceAround(text, start, end).text),
      };
      const why = rejectReason(text, match, p);
      if (why) match.rejected = why;
      found.push(match);
    }
  }
  // Overlapping matches describe the same phrase ("7-day free trial" can also
  // read as "day free"): keep the explicit one, then the longest, then the earliest.
  found.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const kept: DurationMatch[] = [];
  for (const m of found) {
    const clash = kept.findIndex((k) => m.start < k.end && k.start < m.end);
    if (clash === -1) {
      kept.push(m);
      continue;
    }
    const k = kept[clash]!;
    const better =
      (!!k.rejected && !m.rejected) ||
      (!!k.rejected === !!m.rejected && ((m.explicit && !k.explicit) || (m.explicit === k.explicit && m.end - m.start > k.end - k.start)));
    if (better) kept[clash] = m;
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** Accepted trial durations in the text, in order of appearance. */
export function findDurations(text: string): DurationMatch[] {
  return findAllDurations(text).filter((m) => !m.rejected);
}

/** Every candidate including rejected ones, with the reason. For tests and the corpus report. */
export function explainDurations(text: string): DurationMatch[] {
  return findAllDurations(text);
}

// ---------------------------------------------------------------- prices

const CURRENCY_PREFIX: [RegExp, string][] = [
  [/^US\$/i, 'USD'],
  [/^(?:CA\$|C\$)/i, 'CAD'],
  [/^(?:AU\$|A\$)/i, 'AUD'],
  [/^NZ\$/i, 'NZD'],
  [/^HK\$/i, 'HKD'],
  [/^S\$/i, 'SGD'],
  [/^R\$/i, 'BRL'],
  [/^\$/, 'USD'],
  [/^€/, 'EUR'],
  [/^£/, 'GBP'],
  [/^¥/, 'JPY'],
  [/^₹/, 'INR'],
];
const CODES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'INR', 'SEK', 'NOK', 'DKK', 'PLN', 'BRL', 'MXN', 'SGD', 'HKD'];
const SUFFIX_SYMBOLS: Record<string, string> = { '€': 'EUR', '£': 'GBP', $: 'USD', kr: 'SEK', 'zł': 'PLN', zl: 'PLN' };

const AMOUNT = String.raw`(\d{1,3}(?:[,.]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const PREFIX_RE = new RegExp(
  String.raw`(US\$|CA\$|C\$|AU\$|A\$|NZ\$|HK\$|S\$|R\$|\$|€|£|¥|₹|\b(?:${CODES.join('|')})\s?)\s?${AMOUNT}(?![\d])`,
  'g',
);
const SUFFIX_RE = new RegExp(String.raw`(?<![\d.,$€£])${AMOUNT}\s?(€|£|\b(?:${CODES.join('|')}|kr|zł|zl)\b)`, 'g');

/**
 * "9.99" -> 999, "9,99" -> 999, "1,299.00" -> 129900, "1.299,00" -> 129900, "1,299" -> 129900.
 * The last separator is the decimal point when one or two digits follow it.
 */
export function parseAmount(raw: string): number | null {
  const m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(raw);
  if (!m) return null;
  const whole = m[1]!.replace(/[.,]/g, '');
  if (!/^\d+$/.test(whole)) return null;
  const frac = m[2] ? m[2].padEnd(2, '0') : '00';
  return Number(whole) * 100 + Number(frac);
}

const PERIOD_WORDS: Record<string, Period> = {
  month: 'month',
  mo: 'month',
  mth: 'month',
  monthly: 'month',
  year: 'year',
  yr: 'year',
  annum: 'year',
  yearly: 'year',
  annually: 'year',
  annual: 'year',
  week: 'week',
  wk: 'week',
  weekly: 'week',
  quarter: 'quarter',
  qtr: 'quarter',
  quarterly: 'quarter',
};

const SEAT = String.raw`(?:(?:user|seat|member|person)\s*(?:\/|per)\s*)?`;
const PERIOD_SLASH = new RegExp(
  String.raw`^\s*(?:(?:USD|EUR|GBP|CAD|AUD)\s*)?(?:\+\s*(?:tax|vat|gst)\s*)?(?:\/|per|a|an|each|every)\s*${SEAT}(month|mo|mth|year|yr|annum|week|wk|quarter|qtr)s?\b`,
  'i',
);
const PERIOD_ADVERB = /^\s*(?:(?:USD|EUR|GBP|CAD|AUD)\s*)?(monthly|yearly|annually|weekly|quarterly)\b/i;
const PERIOD_BILLED = /^[^.!?$€£]{0,25}?\b(?:billed|paid|charged)\s+(?:once\s+)?(?:a\s+)?(monthly|annually|yearly|weekly|quarterly|month|year|every\s+(?:month|year|week))\b/i;

const THEN_BEFORE = /\b(?:then|after(?:wards)?|thereafter|renews?\s+(?:at|for)|renewing\s+at|auto-renews?(?:\s+(?:at|for))?|billed(?:\s+at)?|charged|converts?\s+to|continues?\s+at|rolls?\s+over\s+to|regular\s+price\s+of)\b[^.!?$€£]{0,20}$/i;
const THEN_AFTER = /^[^.!?]{0,35}?\b(?:after\s+(?:the\s+|your\s+)?(?:free\s+)?trial|after\s+(?:the|your)\s+first|once\s+(?:the\s+|your\s+)?(?:free\s+)?trial|when\s+(?:the\s+|your\s+)?(?:free\s+)?trial|thereafter|afterwards|until\s+(?:you\s+)?cancel)/i;
const NOT_PRICE_BEFORE = /\b(?:save|saving|off|discount|was|regularly|reg\.|normally|value|worth|credit|cashback|bonus|fee|deposit|shipping|over|under|up\s+to|from)\b[^.!?]{0,8}$/i;
const NOT_PRICE_AFTER = /^\s*(?:off|discount|credit|value|savings?|%|cash\s?back|gift)\b/i;
const INTRO_AFTER = new RegExp(String.raw`^\s*(?:for|during)\s+(?:the\s+first\s+|your\s+first\s+)?(?:${NUM}${SEP}${UNIT}|(?:first\s+)?(?:day|week|month))\b`, 'i');

export interface PriceMatch {
  price: Price;
  start: number;
  end: number;
  /** Higher is more likely to be the post-trial price. */
  score: number;
}

function periodAfter(text: string, end: number): { period?: Period; billedAnnually: boolean; end: number } {
  const rest = text.slice(end, end + 60);
  let period: Period | undefined;
  let consumed = 0;
  const slash = PERIOD_SLASH.exec(rest) ?? PERIOD_ADVERB.exec(rest);
  if (slash) {
    period = PERIOD_WORDS[slash[1]!.toLowerCase()];
    consumed = slash[0].length;
  }
  const billed = PERIOD_BILLED.exec(rest.slice(consumed));
  let billedAnnually = false;
  if (billed) {
    const word = billed[1]!.toLowerCase().replace(/^every\s+/, '');
    const billedPeriod = PERIOD_WORDS[word];
    if (!period) period = billedPeriod;
    else if (period === 'month' && billedPeriod === 'year') billedAnnually = true;
    consumed += billed[0].length;
  }
  return { period, billedAnnually, end: end + consumed };
}

function currencyFromPrefix(raw: string): string | null {
  const t = raw.trim();
  for (const [re, code] of CURRENCY_PREFIX) if (re.test(t)) return code;
  const code = t.toUpperCase();
  return CODES.includes(code) ? code : null;
}

function symbolFor(currency: string): string {
  return { USD: '$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', CAD: 'CA$', AUD: 'A$' }[currency] ?? `${currency} `;
}

/** Every price-looking amount in the text, scored by how likely it is to be the post-trial charge. */
export function findPrices(raw: string): PriceMatch[] {
  const text = normalizeText(raw);
  const out: PriceMatch[] = [];
  const consider = (start: number, amountEnd: number, amountRaw: string, currency: string | null) => {
    if (!currency) return;
    const cents = parseAmount(amountRaw);
    if (cents === null || cents === 0 || cents > 10_000_000) return;
    const { period, billedAnnually, end } = periodAfter(text, amountEnd);
    const before = text.slice(Math.max(0, start - 40), start);
    const after = text.slice(end, end + 50);
    let score = 0;
    if (period) score += 2;
    if (THEN_BEFORE.test(before)) score += 3;
    if (THEN_AFTER.test(after)) score += 3;
    if (NOT_PRICE_BEFORE.test(before) || NOT_PRICE_AFTER.test(text.slice(amountEnd, amountEnd + 20))) score -= 4;
    if (INTRO_AFTER.test(text.slice(amountEnd, amountEnd + 40))) score -= 4;
    const price: Price = { cents, currency };
    if (period) price.period = period;
    if (billedAnnually) {
      price.cents = cents * 12;
      price.period = 'year';
      price.note = `${symbolFor(currency)}${(cents / 100).toFixed(2)}/mo billed annually`;
    }
    out.push({ price, start, end, score });
  };
  for (const m of text.matchAll(PREFIX_RE)) {
    consider(m.index, m.index + m[0].length, m[2]!, currencyFromPrefix(m[1]!));
  }
  for (const m of text.matchAll(SUFFIX_RE)) {
    const sym = m[2]!.trim();
    const currency = SUFFIX_SYMBOLS[sym] ?? (CODES.includes(sym.toUpperCase()) ? sym.toUpperCase() : null);
    // A prefix match may already cover this amount ("$9.99 USD").
    if (out.some((p) => m.index < p.end && p.start < m.index + m[0].length)) continue;
    consider(m.index, m.index + m[0].length, m[1]!, currency);
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * The most likely post-trial price for a trial mentioned at [start, end):
 * the best-scoring price with a period or a then/after cue, preferring the
 * same sentence, then the nearest, then prices after the mention over
 * prices before it. `sentence` is the [start, end) of the mention's sentence.
 */
export function pickPrice(
  prices: PriceMatch[],
  start: number,
  end: number,
  sentence?: { start: number; end: number },
): PriceMatch | null {
  let best: PriceMatch | null = null;
  let bestKey = -Infinity;
  for (const p of prices) {
    if (p.score < 2) continue;
    const distance = p.start >= end ? p.start - end : (start - p.end) * 1.5;
    if (distance > 260) continue;
    const sameSentence = !!sentence && p.start >= sentence.start && p.end <= sentence.end;
    const key = (p.score + (sameSentence ? 1 : 0)) * 1000 - distance;
    if (key > bestKey) {
      best = p;
      bestKey = key;
    }
  }
  return best;
}

// ---------------------------------------------------------------- single-text convenience

export interface TextOffer {
  duration: Duration;
  price?: Price;
  /** The matched trial phrase. */
  phrase: string;
  /** The sentence it came from, trimmed for display. */
  snippet: string;
  explicit: boolean;
  start: number;
}

export function snippetAround(text: string, start: number, end: number, max = 160): string {
  const s = sentenceAround(text, start, end);
  if (s.text.length <= max) return s.text;
  const relStart = start - s.offset;
  const from = Math.max(0, Math.min(relStart - Math.floor((max - (end - start)) / 2), s.text.length - max));
  return `${from > 0 ? '…' : ''}${s.text.slice(from, from + max).trim()}${from + max < s.text.length ? '…' : ''}`;
}

/** Trial offers in one piece of text, each with the price nearest to it (if any). */
export function parseOffers(raw: string): TextOffer[] {
  const text = normalizeText(raw);
  const prices = findPrices(text);
  return findDurations(text).map((d) => {
    const offer: TextOffer = {
      duration: d.duration,
      phrase: d.text,
      snippet: snippetAround(text, d.start, d.end),
      explicit: d.explicit,
      start: d.start,
    };
    const sentence = sentenceAround(text, d.start, d.end);
    const p = pickPrice(prices, d.start, d.end, { start: sentence.offset, end: sentence.offset + sentence.text.length });
    if (p) offer.price = p.price;
    return offer;
  });
}

const NO_CARD = /\b(?:no\s+credit\s+card|no\s+card\s+(?:required|needed)|without\s+(?:a\s+)?(?:credit\s+)?card|no\s+payment\s+(?:details|info(?:rmation)?|method)\s+(?:required|needed)|credit\s+card\s+not\s+required)\b/i;

/** The page says no card is needed, so the trial may simply end instead of billing. */
export function mentionsNoCard(text: string): boolean {
  return NO_CARD.test(normalizeText(text));
}
