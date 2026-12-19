import { describe, expect, it } from 'vitest';
import {
  explainDurations,
  findDurations,
  findPrices,
  mentionsNoCard,
  normalizeText,
  parseAmount,
  parseOffers,
  pickPrice,
  sentenceAround,
  snippetAround,
} from '../src/core/parse';

describe('normalizeText', () => {
  it('unifies dashes, spaces and apostrophes', () => {
    expect(normalizeText('7‑day free–trial  you’ll')).toBe("7-day free-trial you'll");
  });
});

describe('parseAmount', () => {
  it.each([
    ['9.99', 999],
    ['9,99', 999],
    ['9.9', 990],
    ['12', 1200],
    ['1,299', 129900],
    ['1,299.00', 129900],
    ['1.299,00', 129900],
    ['1.000', 100000],
    ['119.99', 11999],
  ])('%s -> %i', (raw, cents) => expect(parseAmount(raw)).toBe(cents));
});

describe('sentenceAround', () => {
  it('does not split on decimal points', () => {
    const t = 'Hello. Start a 7-day free trial, then $9.99/month. Cancel anytime.';
    const i = t.indexOf('7-day');
    expect(sentenceAround(t, i, i + 5).text).toBe('Start a 7-day free trial, then $9.99/month.');
  });
});

describe('findDurations', () => {
  it('reads number words, digits and hyphenation', () => {
    const got = (s: string) => findDurations(s).map((m) => `${m.duration.count} ${m.duration.unit}`);
    expect(got('a two-week free trial')).toEqual(['2 week']);
    expect(got('one month free trial')).toEqual(['1 month']);
    expect(got('14day free trial')).toEqual(['14 day']);
    expect(got('twenty-one day trial')).toEqual(['21 day']);
    expect(got('Stream free for a month')).toEqual(['1 month']);
    expect(got('first month free')).toEqual(['1 month']);
    expect(got('1 yr free trial')).toEqual(['1 year']);
    expect(got('Free for a whole month')).toEqual(['1 month']);
    expect(got('Your first 14 days are on the house')).toEqual(['14 day']);
    expect(got('Pay nothing for 30 days')).toEqual(['30 day']);
    expect(got('Start free - 7 days')).toEqual(['7 day']);
    expect(got('Start your free week')).toEqual(['1 week']);
    expect(got('14 days of Pro, free')).toEqual(['14 day']);
  });

  it('finds every offer in a block, in order', () => {
    const got = findDurations('Monthly: 7-day free trial. Annual: 30-day free trial.');
    expect(got.map((m) => m.duration.count)).toEqual([7, 30]);
  });

  it('rejects absurd lengths', () => {
    expect(findDurations('999-day free trial')).toEqual([]);
    expect(findDurations('0-day free trial')).toEqual([]);
    expect(findDurations('36 months free')).toEqual([]);
  });

  it('never matches a bare duration', () => {
    expect(findDurations('Delivered in 30 days')).toEqual([]);
    expect(findDurations('30 days')).toEqual([]);
  });

  it('marks a duration explicit when "trial" is in the sentence', () => {
    expect(findDurations('Free for 30 days during your trial.')[0]!.explicit).toBe(true);
    expect(findDurations('Free for 30 days.')[0]!.explicit).toBe(false);
  });

  it('explains why look-alikes were rejected', () => {
    const why = (s: string) => explainDurations(s).map((m) => m.rejected);
    expect(why('Participants in the 12-week clinical trial')).toEqual(['medical or legal trial']);
    expect(why('Get 2 months free with annual billing')).toEqual(['annual-billing discount']);
    expect(why('Pay annually and get 2 months free')).toEqual(['annual-billing discount']);
    expect(why('7 days free returns')).toEqual(['free shipping/returns, not a trial']);
    expect(why('Try it risk-free for 30 days')).toEqual(['risk-free (money-back) period']);
    expect(why('Your 14-day trial has ended')).toEqual(['trial already ended']);
    expect(why('Free shipping, and the first month free for returns')).toEqual(['shipping, returns or guarantee']);
    expect(why('A 2-week trial separation')).toEqual(['not a subscription trial']);
    expect(why('Our testers ran a 6-month trial of the new shell')).toEqual(['a trial that took place, not an offer']);
    expect(why('During the 30-day free trial you can cancel anytime')).toEqual([undefined]);
    expect(why('Earn 2 months free for every friend you refer')).toEqual(['referral reward']);
    expect(why('100-day sleep trial. Not for you? Return it for a full refund.')).toEqual(['return-for-refund period']);
  });

  it('keeps a real trial even when the sentence also mentions annual billing', () => {
    const got = parseOffers('First month free, then $99 billed annually.');
    expect(got[0]?.duration).toEqual({ count: 1, unit: 'month' });
    expect(got[0]?.price).toEqual({ cents: 9900, currency: 'USD', period: 'year' });
  });
});

describe('findPrices', () => {
  it('reads symbols, codes and suffix currencies', () => {
    const cur = (s: string) => findPrices(s).map((p) => `${p.price.cents} ${p.price.currency}`);
    expect(cur('$9.99')).toEqual(['999 USD']);
    expect(cur('US$9.99')).toEqual(['999 USD']);
    expect(cur('CA$12')).toEqual(['1200 CAD']);
    expect(cur('A$14.99')).toEqual(['1499 AUD']);
    expect(cur('€4,99')).toEqual(['499 EUR']);
    expect(cur('4,99 €')).toEqual(['499 EUR']);
    expect(cur('£7.99')).toEqual(['799 GBP']);
    expect(cur('USD 1,299.00')).toEqual(['129900 USD']);
    expect(cur('CHF 9.90')).toEqual(['990 CHF']);
    expect(cur('99 kr')).toEqual(['9900 SEK']);
    expect(cur('₹199')).toEqual(['19900 INR']);
  });

  it('does not double-count "$9.99 USD"', () => {
    expect(findPrices('$9.99 USD/month')).toHaveLength(1);
    expect(findPrices('$9.99 USD/month')[0]!.price.period).toBe('month');
  });

  it('reads billing periods in their common spellings', () => {
    const per = (s: string) => findPrices(s)[0]?.price.period;
    expect(per('$9.99/month')).toBe('month');
    expect(per('$9.99/mo')).toBe('month');
    expect(per('$9.99 per month')).toBe('month');
    expect(per('$9.99 a month')).toBe('month');
    expect(per('$9.99 monthly')).toBe('month');
    expect(per('$99/yr')).toBe('year');
    expect(per('$99 per annum')).toBe('year');
    expect(per('$99 billed annually')).toBe('year');
    expect(per('$2.49/wk')).toBe('week');
    expect(per('$25 per quarter')).toBe('quarter');
    expect(per('$12/user/month')).toBe('month');
    expect(per('$12 per seat per month')).toBe('month');
    expect(per('$9.99 + tax / month')).toBe('month');
    expect(per('$9.99')).toBeUndefined();
  });

  it('turns "$X/mo billed annually" into the yearly charge and says so', () => {
    expect(findPrices('$8.33/mo billed annually')[0]!.price).toEqual({
      cents: 9996,
      currency: 'USD',
      period: 'year',
      note: '$8.33/mo billed annually',
    });
  });

  it('scores discounts and intro prices down, then/after cues up', () => {
    const [save, then] = findPrices('Save $20 today, then $14.99/month');
    expect(save!.score).toBeLessThan(0);
    expect(then!.score).toBe(5);
    expect(findPrices('$1 for 7 days')[0]!.score).toBeLessThan(0);
    expect(findPrices('$9.99/mo after your free trial')[0]!.score).toBe(5);
  });

  it('ignores zero amounts', () => {
    expect(findPrices('$0 today')).toEqual([]);
  });
});

describe('pickPrice', () => {
  it('needs a period or a then/after cue', () => {
    const text = 'A 7-day free trial. Gift cards from $25.';
    const d = findDurations(text)[0]!;
    expect(pickPrice(findPrices(text), d.start, d.end)).toBeNull();
  });

  it('prefers the nearest price in a block with several plans', () => {
    const offers = parseOffers('Basic $5/mo with a 7-day free trial. Pro $12/mo with a 14-day free trial.');
    expect(offers.map((o) => [o.duration.count, o.price?.cents])).toEqual([
      [7, 500],
      [14, 1200],
    ]);
  });
});

describe('parseOffers', () => {
  it('returns the phrase and a readable snippet', () => {
    const [o] = parseOffers('Welcome! Start your 7-day free trial, then $9.99/month. Cancel anytime.');
    expect(o!.phrase).toBe('7-day free trial');
    expect(o!.snippet).toBe('Start your 7-day free trial, then $9.99/month.');
  });

  it('trims long snippets around the match', () => {
    const long = `${'Lorem ipsum dolor sit amet '.repeat(10)}with a 7-day free trial ${'and more words '.repeat(10)}`;
    const s = snippetAround(normalizeText(long), normalizeText(long).indexOf('7-day'), normalizeText(long).indexOf('7-day') + 16, 80);
    expect(s.length).toBeLessThanOrEqual(82);
    expect(s).toContain('7-day free trial');
    expect(s.startsWith('…')).toBe(true);
  });
});

describe('mentionsNoCard', () => {
  it.each(['No credit card required', 'no card needed', 'Start without a credit card', 'No payment details required', 'Credit card not required'])(
    '%s',
    (s) => expect(mentionsNoCard(s)).toBe(true),
  );
  it('is false otherwise', () => expect(mentionsNoCard('Add a card to start')).toBe(false));
});
