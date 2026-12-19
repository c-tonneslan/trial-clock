import { describe, expect, it } from 'vitest';
import { negatives, positives } from './fixtures/corpus';
import { holdoutNegatives, holdoutPositives } from './fixtures/holdout';
import { holdout2Negatives, holdout2Positives } from './fixtures/holdout2';
import { scoreCorpus } from './corpus-metrics';

describe('development corpus', () => {
  const r = scoreCorpus(positives, negatives);

  it('has a meaningful number of cases', () => {
    expect(positives.length).toBeGreaterThanOrEqual(70);
    expect(negatives.length).toBeGreaterThanOrEqual(45);
  });

  it('finds no trial in any look-alike', () => {
    expect(r.falsePositives).toEqual([]);
  });

  it('finds the right duration in every offer', () => {
    expect(r.missed.map((c) => c.text)).toEqual([]);
    expect(r.wrongDuration.map((c) => c.text)).toEqual([]);
  });

  it('gets the post-trial price right, including "no price"', () => {
    expect(r.priceWrong.map(({ c, got }) => ({ text: c.text, expected: c.price, got }))).toEqual([]);
  });
});

describe('holdout corpus (not used for tuning; see fixtures/holdout.ts)', () => {
  const r = scoreCorpus(holdoutPositives, holdoutNegatives);
  // Floors, set to the measured numbers when the holdout was first scored.
  // Raise them when the parser improves; never lower them to make a change pass.
  it('does not get worse', () => {
    expect(r.precision).toBeGreaterThanOrEqual(HOLDOUT_FLOOR.precision);
    expect(r.recall).toBeGreaterThanOrEqual(HOLDOUT_FLOOR.recall);
  });
});

// First scored 2026-12-19 on the frozen parser: 23 of 26 detections right, 23 of 30 offers found.
// Raised to 30/30 after the fixes in "Handle phrasings the holdout corpus missed"; from then on
// this set is no longer blind (holdout2.ts is).
const HOLDOUT_FLOOR = { precision: 1, recall: 1 };

describe('holdout 2 corpus (blind; see fixtures/holdout2.ts)', () => {
  const r = scoreCorpus(holdout2Positives, holdout2Negatives);
  it('does not get worse', () => {
    // Scored once on 2026-12-19: 19 of 21 detections right, 19 of 20 offers found,
    // 17 of 19 prices exact. Known failures are listed in the README.
    expect(r.precision).toBeGreaterThanOrEqual(19 / 21);
    expect(r.recall).toBeGreaterThanOrEqual(19 / 20);
    expect(r.priceCorrect).toBeGreaterThanOrEqual(17);
  });
});
