// Scores the parser against a corpus. Shared by corpus.test.ts and scripts/corpus-report.ts.
import { parseOffers } from '../src/core/parse';
import type { PositiveCase } from './fixtures/corpus';

export interface CorpusResult {
  positives: number;
  negatives: number;
  /** Positives where the first offer found has the right duration. */
  truePositives: number;
  /** Positives where an offer was found but with the wrong duration. */
  wrongDuration: PositiveCase[];
  /** Positives where nothing was found. */
  missed: PositiveCase[];
  /** Negatives where something was found. */
  falsePositives: string[];
  precision: number;
  recall: number;
  /** Of the true positives, how many got the price exactly right (including "no price"). */
  priceCorrect: number;
  priceWrong: { c: PositiveCase; got: unknown }[];
}

function samePrice(a: PositiveCase['price'], b: ReturnType<typeof parseOffers>[number]['price']): boolean {
  if (!a) return !b;
  return !!b && a.cents === b.cents && a.currency === b.currency && (a.period ?? null) === (b.period ?? null);
}

export function scoreCorpus(positives: PositiveCase[], negatives: string[]): CorpusResult {
  const r: CorpusResult = {
    positives: positives.length,
    negatives: negatives.length,
    truePositives: 0,
    wrongDuration: [],
    missed: [],
    falsePositives: [],
    precision: 0,
    recall: 0,
    priceCorrect: 0,
    priceWrong: [],
  };
  for (const c of positives) {
    const top = parseOffers(c.text)[0];
    if (!top) r.missed.push(c);
    else if (top.duration.count !== c.duration.count || top.duration.unit !== c.duration.unit) r.wrongDuration.push(c);
    else {
      r.truePositives++;
      if (samePrice(c.price, top.price)) r.priceCorrect++;
      else r.priceWrong.push({ c, got: top.price ?? null });
    }
  }
  for (const n of negatives) if (parseOffers(n).length > 0) r.falsePositives.push(n);
  const detected = r.truePositives + r.wrongDuration.length + r.falsePositives.length;
  r.precision = detected ? r.truePositives / detected : 1;
  r.recall = r.truePositives / positives.length;
  return r;
}
