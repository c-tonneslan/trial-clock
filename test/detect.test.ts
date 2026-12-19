import { describe, expect, it } from 'vitest';
import { AUTO_PROMPT_MIN_SCORE, detectOffers } from '../src/core/detect';
import { blockWeight } from '../src/core/snapshot';
import { block, button, footer, h1, h2 } from './helpers';

describe('blockWeight', () => {
  it('ranks headings, big text and buttons above body copy, and footers below', () => {
    const w = (o: Partial<Parameters<typeof blockWeight>[0]>) =>
      blockWeight({ tag: 'p', fontSizePx: 16, bold: false, cta: false, region: 'main', ...o });
    expect(w({ tag: 'h1', fontSizePx: 40 })).toBe(6);
    expect(w({ tag: 'h2' })).toBe(3);
    expect(w({ tag: 'button', cta: true })).toBe(2);
    expect(w({})).toBe(0);
    expect(w({ bold: true })).toBe(0.5);
    expect(w({ region: 'footer' })).toBe(-3);
    expect(w({ tag: 'h3', region: 'aside' })).toBe(1);
  });
});

describe('detectOffers', () => {
  it('finds the hero offer and its price on a typical sign-up page', () => {
    const blocks = [
      block('Brindlecast', { region: 'header' }),
      h1('Start your 7-day free trial'),
      block('Then $9.99/month. Cancel anytime.'),
      button('Start free trial'),
      footer('30-day money-back guarantee. Free shipping on merch over $50.'),
    ];
    const [top, ...rest] = detectOffers(blocks);
    expect(top!.duration).toEqual({ count: 7, unit: 'day' });
    expect(top!.price).toEqual({ cents: 999, currency: 'USD', period: 'month' });
    expect(top!.phrase).toBe('7-day free trial');
    expect(top!.score).toBeGreaterThanOrEqual(AUTO_PROMPT_MIN_SCORE);
    expect(rest).toEqual([]);
  });

  it('prefers the offer next to the call to action over one in the footer', () => {
    const blocks = [
      h1('Try Mossgrove Music 1 month free'),
      button('Get started'),
      block('Plans start at $10.99/month after your trial.'),
      footer('Mossgrove for Teams: 14-day free trial.'),
    ];
    const got = detectOffers(blocks);
    expect(got[0]!.duration).toEqual({ count: 1, unit: 'month' });
    expect(got[0]!.price?.cents).toBe(1099);
    expect(got.at(-1)!.duration).toEqual({ count: 14, unit: 'day' });
    expect(got.at(-1)!.score).toBeLessThan(AUTO_PROMPT_MIN_SCORE);
  });

  it('offers every plan price when one trial line covers several plans', () => {
    const blocks = [
      h2('Every plan starts with a 14-day free trial'),
      block('Basic'),
      block('$5/month'),
      block('Pro'),
      block('$12/month'),
      block('Team'),
      block('$20/month'),
    ];
    const got = detectOffers(blocks);
    expect(got.map((c) => c.price?.cents)).toEqual([500, 1200, 2000]);
    expect(got.every((c) => c.duration.count === 14)).toBe(true);
    expect(got[0]!.score).toBeGreaterThan(got[1]!.score);
  });

  it('finds all three plan prices when each card has a name, price, blurb and button', () => {
    const card = (name: string, price: string) => [block(name, { weight: 2 }), block(price, { weight: 1 }), block('Short description of the plan.'), button(`Choose ${name}`)];
    const blocks = [h2('Every plan starts with a 14-day free trial'), block('Pick a plan now and change it any time.'), ...card('Basic', '$8/month'), ...card('Plus', '$14/month'), ...card('Family', '$22/month')];
    expect(detectOffers(blocks).map((c) => c.price?.cents)).toEqual([800, 1400, 2200]);
  });

  it('merges repeats of the same offer and keeps the copy with a price', () => {
    const blocks = [
      h1('7-day free trial'),
      button('Start your free trial'),
      block('FAQ: How long is the trial? You get a 7-day free trial, then $9.99/mo.'),
    ];
    const got = detectOffers(blocks);
    expect(got).toHaveLength(1);
    expect(got[0]!.price?.cents).toBe(999);
  });

  it('keeps distinct offers on one page apart (monthly vs annual)', () => {
    const blocks = [
      h2('Monthly'),
      block('7-day free trial, then $9.99/month'),
      h2('Annual'),
      block('30-day free trial, then $99/year'),
      button('Choose a plan'),
    ];
    const got = detectOffers(blocks);
    expect(got.map((c) => `${c.duration.count}${c.duration.unit} ${c.price?.cents}`).sort()).toEqual(['30day 9900', '7day 999']);
  });

  it('scores a passing mention in an article below the prompt threshold', () => {
    const blocks = [
      h1('The history of streaming'),
      block('Back then, most services offered a 30-day free trial to new customers.'),
      block('That changed when ad-supported tiers arrived.'),
    ];
    const got = detectOffers(blocks);
    expect(got).toHaveLength(1);
    expect(got[0]!.score).toBeLessThan(AUTO_PROMPT_MIN_SCORE);
  });

  it('flags "no credit card required" next to the offer', () => {
    expect(detectOffers([h1('14-day free trial'), block('No credit card required.')])[0]!.noCardRequired).toBe(true);
    expect(detectOffers([h1('14-day free trial'), block('Then $5/mo.')])[0]!.noCardRequired).toBe(false);
  });

  it('returns nothing for a shop page full of look-alikes', () => {
    const blocks = [
      h1('Tumbleweed Outfitters'),
      block('Free shipping on orders over $50'),
      block('30-day money-back guarantee'),
      block('Free returns within 30 days'),
      button('Add to cart'),
      footer('Join our newsletter. Cancel anytime.'),
    ];
    expect(detectOffers(blocks)).toEqual([]);
  });

  it('does not take prices from the footer for a trial without one', () => {
    const got = detectOffers([h1('Try 30 days free'), footer('Gift cards from $25/month')]);
    expect(got[0]!.price).toBeUndefined();
  });
});
