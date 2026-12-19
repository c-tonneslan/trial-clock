// Prints precision/recall of the trial parser on the test corpora.
//   npm run corpus
import { negatives, positives } from '../test/fixtures/corpus';
import { holdoutNegatives, holdoutPositives } from '../test/fixtures/holdout';
import { holdout2Negatives, holdout2Positives } from '../test/fixtures/holdout2';
import { scoreCorpus } from '../test/corpus-metrics';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

for (const [name, pos, neg] of [
  ['development corpus', positives, negatives],
  ['holdout corpus (used for fixes, no longer blind)', holdoutPositives, holdoutNegatives],
  ['holdout 2 corpus (blind)', holdout2Positives, holdout2Negatives],
] as const) {
  const r = scoreCorpus(pos, neg);
  console.log(`\n${name}: ${r.positives} offers, ${r.negatives} look-alikes`);
  console.log(`  duration precision ${pct(r.precision)}  recall ${pct(r.recall)}  (TP ${r.truePositives}, wrong ${r.wrongDuration.length}, missed ${r.missed.length}, FP ${r.falsePositives.length})`);
  console.log(`  price exactly right on ${r.priceCorrect}/${r.truePositives} detected offers (${pct(r.priceCorrect / Math.max(1, r.truePositives))})`);
  for (const c of r.missed) console.log(`  MISSED  ${c.text}`);
  for (const c of r.wrongDuration) console.log(`  WRONG   ${c.text}`);
  for (const t of r.falsePositives) console.log(`  FP      ${t}`);
  for (const { c, got } of r.priceWrong) console.log(`  PRICE   ${c.text}  expected ${JSON.stringify(c.price)} got ${JSON.stringify(got)}`);
}
