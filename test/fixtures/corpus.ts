// Trial-offer phrasings and look-alikes the parser is measured against.
//
// Written by hand in the style of real sign-up, pricing and checkout pages,
// for invented services. This is the development set: the parser was tuned
// while it grew, so its score here is a regression guard, not an estimate of
// real-world accuracy. holdout.ts was written after the parser was frozen.
import type { Duration, Period } from '../../src/core/types';

export interface PositiveCase {
  text: string;
  duration: Duration;
  /** Expected post-trial price; null means the text has none and none should be invented. */
  price: { cents: number; currency: string; period?: Period } | null;
}

const d = (count: number, unit: Duration['unit']): Duration => ({ count, unit });
const usd = (cents: number, period?: Period) => ({ cents, currency: 'USD', period });
const eur = (cents: number, period?: Period) => ({ cents, currency: 'EUR', period });
const gbp = (cents: number, period?: Period) => ({ cents, currency: 'GBP', period });

export const positives: PositiveCase[] = [
  // "N-day free trial" and friends
  { text: 'Start your 7-day free trial', duration: d(7, 'day'), price: null },
  { text: 'Start your 7-day free trial. Then $9.99/month. Cancel anytime.', duration: d(7, 'day'), price: usd(999, 'month') },
  { text: 'Try Brindlecast Plus with a 14-day free trial, then $4.99/mo.', duration: d(14, 'day'), price: usd(499, 'month') },
  { text: '30-day free trial · $12 per month after', duration: d(30, 'day'), price: usd(1200, 'month') },
  { text: 'Every plan comes with a 14 day trial. No credit card required.', duration: d(14, 'day'), price: null },
  { text: 'Claim your one-month free trial today', duration: d(1, 'month'), price: null },
  { text: 'Sign up for a two-week free trial of Quillfeather Pro.', duration: d(2, 'week'), price: null },
  { text: 'Get a 1-month Premium trial. €9,99/month after trial ends.', duration: d(1, 'month'), price: eur(999, 'month') },
  { text: 'START 7 DAY FREE TRIAL', duration: d(7, 'day'), price: null },
  { text: 'Begin your 30-day risk-free trial, then just $79/year.', duration: d(30, 'day'), price: usd(7900, 'year') },
  { text: 'Includes a 3-month free trial for new members. Renews at £8.99/month.', duration: d(3, 'month'), price: gbp(899, 'month') },
  { text: 'Enjoy a 90-day free trial of Hollowpine Cloud Storage.', duration: d(90, 'day'), price: null },
  { text: 'Unlock everything with a 7‑day free trial (then $59.99/yr).', duration: d(7, 'day'), price: usd(5999, 'year') },
  { text: 'A 10-day free trial is included with every new account.', duration: d(10, 'day'), price: null },
  { text: 'Try the 1-week trial for free and upgrade anytime.', duration: d(1, 'week'), price: null },
  { text: 'Your 14-day free trial starts today. After your trial, you will be charged $15.00 per month.', duration: d(14, 'day'), price: usd(1500, 'month') },
  { text: '7-day free trial, then US$6.99/month', duration: d(7, 'day'), price: usd(699, 'month') },
  { text: 'Start a 30 day free trial - $29/mo after', duration: d(30, 'day'), price: usd(2900, 'month') },
  { text: 'Fernwick Fitness: 14-day free trial, then CA$12.99 monthly', duration: d(14, 'day'), price: { cents: 1299, currency: 'CAD', period: 'month' } },
  { text: 'Pro: $8/mo billed annually. 14-day free trial, no credit card required.', duration: d(14, 'day'), price: { cents: 9600, currency: 'USD', period: 'year' } },
  { text: 'Start your 7 day free trial today and then pay just $2.49 per week.', duration: d(7, 'day'), price: usd(249, 'week') },
  { text: 'Sign up now for a 21-day free trial. Plans start at $19/month after the trial.', duration: d(21, 'day'), price: usd(1900, 'month') },
  { text: 'Your 1-year free trial of Orrery Maps includes all features.', duration: d(1, 'year'), price: null },
  { text: '14-day free trial. Then 9,99 € / Monat. Cancel anytime.', duration: d(14, 'day'), price: eur(999) },
  { text: 'Start 30-day free trial. €49.00 per year after your trial.', duration: d(30, 'day'), price: eur(4900, 'year') },

  // "free trial for N" / "trial period of N"
  { text: 'Free trial for 14 days, then $9/month', duration: d(14, 'day'), price: usd(900, 'month') },
  { text: 'The free trial period of 30 days begins when you activate your account.', duration: d(30, 'day'), price: null },
  { text: 'Free trial (7 days) — no commitment', duration: d(7, 'day'), price: null },
  { text: 'Trial period: 14 days. Afterwards £4.99 per month.', duration: d(14, 'day'), price: gbp(499, 'month') },
  { text: 'Your trial lasts 7 days, after which you’ll be billed $11.99 monthly.', duration: d(7, 'day'), price: usd(1199, 'month') },
  { text: 'Free trial: 1 month', duration: d(1, 'month'), price: null },
  { text: 'Get a free trial for the first 30 days, then $5.99/mo.', duration: d(30, 'day'), price: usd(599, 'month') },
  { text: 'Free trial of two weeks for every new subscriber.', duration: d(2, 'week'), price: null },

  // "free for N"
  { text: 'Free for 1 month, then €4,99 per month after your trial.', duration: d(1, 'month'), price: eur(499, 'month') },
  { text: 'Try free for 14 days', duration: d(14, 'day'), price: null },
  { text: 'Try Mossgrove Music free for 1 month', duration: d(1, 'month'), price: null },
  { text: 'Try it free for 30 days. Then $119.99/yr.', duration: d(30, 'day'), price: usd(11999, 'year') },
  { text: 'Free for the first 3 months, then $5/month until you cancel.', duration: d(3, 'month'), price: usd(500, 'month') },
  { text: 'Use Tidewell for free for 7 days.', duration: d(7, 'day'), price: null },
  { text: 'Stream free for a month. Then $12.99/month.', duration: d(1, 'month'), price: usd(1299, 'month') },
  { text: 'Listen free for 3 months, then £10.99/month.', duration: d(3, 'month'), price: gbp(1099, 'month') },
  { text: 'Learn free for 7 days, then just $13.99 a month', duration: d(7, 'day'), price: usd(1399, 'month') },
  { text: 'Read free for 30 days — then $4.99/month. Cancel anytime.', duration: d(30, 'day'), price: usd(499, 'month') },
  { text: 'Watch free for two weeks. After that, $8.99 per month.', duration: d(2, 'week'), price: usd(899, 'month') },
  { text: 'Try it at no cost for 14 days.', duration: d(14, 'day'), price: null },

  // "N days free" / "first N months free"
  { text: '30 days free, then $119.99/yr after trial', duration: d(30, 'day'), price: usd(11999, 'year') },
  { text: 'Get your first 3 months free, then £7.99 a month.', duration: d(3, 'month'), price: gbp(799, 'month') },
  { text: 'First 30 days are free. $14.99/month afterwards.', duration: d(30, 'day'), price: usd(1499, 'month') },
  { text: 'Get 2 months on us when you start your membership today. Then $9.99/mo.', duration: d(2, 'month'), price: usd(999, 'month') },
  { text: 'Try 30 days free', duration: d(30, 'day'), price: null },
  { text: '3 months free for new subscribers, then $10.99/month.', duration: d(3, 'month'), price: usd(1099, 'month') },
  { text: 'Your first 6 months are completely free.', duration: d(6, 'month'), price: null },
  { text: 'Try 14 days for free, then $3.99/week', duration: d(14, 'day'), price: usd(399, 'week') },
  { text: 'Two weeks free! Then just €6.99 a month.', duration: d(2, 'week'), price: eur(699, 'month') },
  { text: '60 days free · auto-renews at $49.99/year', duration: d(60, 'day'), price: usd(4999, 'year') },
  { text: 'Try 1 month for $0, then $16.99/month', duration: d(1, 'month'), price: usd(1699, 'month') },

  // "first month free", "N free months", "N months of free …"
  { text: 'First month free, then $20/month.', duration: d(1, 'month'), price: usd(2000, 'month') },
  { text: 'Your first month is free. You’ll be charged $7.99/mo after that.', duration: d(1, 'month'), price: usd(799, 'month') },
  { text: 'Get your first week free on any meal plan.', duration: d(1, 'week'), price: null },
  { text: 'Get 3 free months of Larkspur Premium. $11.99/month after.', duration: d(3, 'month'), price: usd(1199, 'month') },
  { text: 'New members get a free month of unlimited classes.', duration: d(1, 'month'), price: null },
  { text: 'Enjoy 1 month of Premium for free. Only $10.99/month after.', duration: d(1, 'month'), price: usd(1099, 'month') },
  { text: '30 days of free access, then $6/month', duration: d(30, 'day'), price: usd(600, 'month') },
  { text: '$0 for 14 days, then $29.99/month. Cancel anytime.', duration: d(14, 'day'), price: usd(2999, 'month') },

  // prices with codes, commas, thousands, seats
  { text: 'Start your 14-day free trial. Then USD 1,299.00 per year.', duration: d(14, 'day'), price: usd(129900, 'year') },
  { text: '30-day free trial, then €1.199,00 per year', duration: d(30, 'day'), price: eur(119900, 'year') },
  { text: '14-day free trial. Team plan $12/user/month after your trial.', duration: d(14, 'day'), price: usd(1200, 'month') },
  { text: 'Try 7 days free. Afterwards 4,99 € per month.', duration: d(7, 'day'), price: eur(499, 'month') },
  { text: '7-day free trial, then $79.99 billed annually', duration: d(7, 'day'), price: usd(7999, 'year') },
  { text: '1-month free trial, then $3.33/mo billed yearly', duration: d(1, 'month'), price: { cents: 3996, currency: 'USD', period: 'year' } },
  { text: 'A 7-day free trial, then A$14.99 per month.', duration: d(7, 'day'), price: { cents: 1499, currency: 'AUD', period: 'month' } },
  { text: '30-day free trial then CHF 9.90/month', duration: d(30, 'day'), price: { cents: 990, currency: 'CHF', period: 'month' } },
  { text: 'Free 14-day trial. After the trial, plans are $25 per quarter.', duration: d(14, 'day'), price: usd(2500, 'quarter') },
  { text: '1-week free trial, then £1.99/wk', duration: d(1, 'week'), price: gbp(199, 'week') },

  // offer with an intro price that must not be mistaken for the post-trial price
  { text: 'Save $20 today: start a 7-day free trial, then $14.99/month.', duration: d(7, 'day'), price: usd(1499, 'month') },
  { text: 'Try 30 days free. Regularly $10/month, now $5/month after your trial.', duration: d(30, 'day'), price: usd(500, 'month') },
  { text: 'Start your 14-day free trial — no credit card needed.', duration: d(14, 'day'), price: null },
  { text: 'Start your 7-day free trial. Cancel anytime. 30-day money-back guarantee on annual plans.', duration: d(7, 'day'), price: null },
  { text: 'Includes free shipping on your first box. Start your 7-day free trial, then $59.99 per box, billed every month.', duration: d(7, 'day'), price: usd(5999, 'month') },
];

export const negatives: string[] = [
  'Free shipping on orders over $50',
  'Free shipping and free returns for 30 days',
  '30-day money-back guarantee',
  'Try it risk-free for 30 days with our money-back guarantee.',
  'If you are not satisfied, return it within 60 days for a full refund.',
  'Free plan forever. Cancel anytime.',
  'The Free plan is free forever for up to 3 users.',
  'Cancel anytime. No contracts.',
  'Find a trial lawyer near you',
  'Our trial lawyers have 30 years of experience.',
  'Participants in the 12-week clinical trial received a placebo.',
  'The drug was tested in a 6-month trial with 400 patients.',
  'The jury deliberated for 3 days after a 2-week trial.',
  'Get 2 months free with annual billing',
  'Pay annually and get 2 months free.',
  'Save 20% — 2 months free when you pay yearly',
  'Annual plans include 2 free months',
  '7 days free returns on all orders',
  'Free delivery for 30 days with your first order.',
  'Your 14-day trial has ended.',
  'Your free trial has expired. Choose a plan to continue.',
  'Days free of incidents: 30',
  'Free 2-day shipping on millions of items.',
  'Get free standard delivery in 3-5 business days.',
  'We offer a 1-year warranty on all parts.',
  'Members save $5 every month.',
  'Billed monthly. $9.99/month.',
  'Pricing: Basic $5/mo, Pro $12/mo, Team $20/mo',
  'Start for free. Upgrade anytime.',
  'Free forever. No credit card required.',
  'Sign up free',
  'Try our free online calculator.',
  'Get 50% off for 3 months.',
  '$1 for your first 3 months',
  'Free cancellation up to 24 hours before your stay.',
  'Free parking for 2 hours.',
  'This offer is valid for 7 days only.',
  'Limited time: 3 days left to save 30%.',
  'After 30 days, inactive accounts are deleted.',
  'The trial and error approach took 3 months.',
  'Trial run scheduled for 2 weeks from now.',
  'Free Wi-Fi for 30 minutes',
  'Free storage for 30 days after you cancel.',
  'Returns are free within 30 days.',
  'Keep it for 14 days. If you don’t love it, send it back free.',
  'Free gift with purchase, this week only.',
  'Our clinical trial enrols patients for 12 months.',
  'Free updates for 1 year',
  'The court trial lasted 3 weeks.',
  'Book a free demo — 30 minutes with our team.',
  'Our field testers ran a 6-month trial of the new rain shell on the Pacific Crest Trail.',
];
