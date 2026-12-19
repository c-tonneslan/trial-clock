// Holdout corpus: written after the parser in src/core/parse.ts was frozen
// (commit "Add trial-offer parser with a 128-case development corpus"), and
// not used to tune it. Failures here are reported as-is in the README and by
// `npm run corpus`; the test only guards against the numbers getting worse.
import type { PositiveCase } from './corpus';
import type { Duration, Period } from '../../src/core/types';

const d = (count: number, unit: Duration['unit']): Duration => ({ count, unit });
const p = (cents: number, currency: string, period?: Period) => ({ cents, currency, period });

export const holdoutPositives: PositiveCase[] = [
  { text: 'Kick off a 10-day trial on us. $18/month after that.', duration: d(10, 'day'), price: p(1800, 'USD', 'month') },
  { text: 'New here? Your first 14 days are on the house.', duration: d(14, 'day'), price: null },
  { text: 'Start free — 7 days, then $5.99/mo', duration: d(7, 'day'), price: p(599, 'USD', 'month') },
  { text: 'Free 30-day trial of Tinderbox Notes Pro. After 30 days, $4/month.', duration: d(30, 'day'), price: p(400, 'USD', 'month') },
  { text: 'Get started with 14 days of Pro, free.', duration: d(14, 'day'), price: null },
  { text: 'Enjoy a free 1-month trial, cancel online anytime.', duration: d(1, 'month'), price: null },
  { text: 'Try Saltmarsh Radio Premium free for 3 months. Individual plan only. £11.99/month after.', duration: d(3, 'month'), price: p(1199, 'GBP', 'month') },
  { text: '7 DAYS FREE THEN $12.99/MONTH', duration: d(7, 'day'), price: p(1299, 'USD', 'month') },
  { text: 'Test-drive every feature with our 21 day free trial', duration: d(21, 'day'), price: null },
  { text: 'Start your free week. Then pay $3 a week, cancel whenever.', duration: d(1, 'week'), price: p(300, 'USD', 'week') },
  { text: 'Members enjoy a 45-day trial before billing begins at $99 per year.', duration: d(45, 'day'), price: p(9900, 'USD', 'year') },
  { text: 'Get 1 month free trial*. *Then €7.99/month. Terms apply.', duration: d(1, 'month'), price: p(799, 'EUR', 'month') },
  { text: 'Free trial — 2 weeks. Afterwards CA$9/month.', duration: d(2, 'week'), price: p(900, 'CAD', 'month') },
  { text: 'Your trial: 7 days free, then 59,99 € per year', duration: d(7, 'day'), price: p(5999, 'EUR', 'year') },
  { text: 'Sign up today and get the first two months free.', duration: d(2, 'month'), price: null },
  { text: 'Unlimited access free for 7 days, then just $1.99/week.', duration: d(7, 'day'), price: p(199, 'USD', 'week') },
  { text: 'Begin a 14-day trial, no card required.', duration: d(14, 'day'), price: null },
  { text: 'Try Plus for 1 month free, $6.99/mo after', duration: d(1, 'month'), price: p(699, 'USD', 'month') },
  { text: '30 day trial. $49/yr after. Cancel in two clicks.', duration: d(30, 'day'), price: p(4900, 'USD', 'year') },
  { text: 'Get 3 months of Brightwater Video at no cost, then $14.99 per month.', duration: d(3, 'month'), price: p(1499, 'USD', 'month') },
  { text: 'Free for a whole month. After that it’s $8.50 a month.', duration: d(1, 'month'), price: p(850, 'USD', 'month') },
  { text: 'Start 14-day trial', duration: d(14, 'day'), price: null },
  { text: 'Your 7-day trial includes all premium features. After the trial ends, you’ll pay $9.49 monthly.', duration: d(7, 'day'), price: p(949, 'USD', 'month') },
  { text: '1 month trial free, renews at $10.99/month', duration: d(1, 'month'), price: p(1099, 'USD', 'month') },
  { text: 'Three months free when you sign up before Jan 31. $8.99/mo thereafter.', duration: d(3, 'month'), price: p(899, 'USD', 'month') },
  { text: 'Enjoy 7 free days of Duskfall Games Pass, then $9.99/month.', duration: d(7, 'day'), price: p(999, 'USD', 'month') },
  { text: 'Try it free for 2 weeks — $24 billed yearly after trial', duration: d(2, 'week'), price: p(2400, 'USD', 'year') },
  { text: 'Pay nothing for 30 days, then $7.99/month.', duration: d(30, 'day'), price: p(799, 'USD', 'month') },
  { text: '14-day free trial on all plans. Starter: $15/mo. Growth: $45/mo.', duration: d(14, 'day'), price: p(1500, 'USD', 'month') },
  { text: 'Start your 7-day free trial, then ₹199/month', duration: d(7, 'day'), price: p(19900, 'INR', 'month') },
];

export const holdoutNegatives: string[] = [
  'Free returns within 30 days of delivery.',
  'Enjoy free 2-day delivery with your membership.',
  '100-day risk-free sleep trial on every mattress. Love it or return it for a full refund.',
  'Love it or your money back within 60 days.',
  'Get 2 months free on any annual plan.',
  'Switch to yearly and get 2 months free',
  'Basic: free forever. Pro: $10/month.',
  'The trial begins on Monday and is expected to last 3 weeks, the judge said.',
  'Phase 3 trial results expected in 6 months.',
  'Your free trial ends in 3 days.',
  'Your trial expired 2 days ago.',
  'Free consultation for 30 minutes.',
  'Free cancellation within 48 hours.',
  'We give you 14 days to change your mind.',
  'Free coffee for a month for the winner of our contest!',
  'Spend $50, get free shipping for 3 months.',
  'Price locked for 12 months, then $25/month.',
  'Intro offer: $4.99 for the first 3 months, then $9.99/month.',
  'Get 40% off your first 2 months.',
  'Earn 2 months free for every friend you refer.',
  'Free for students for 4 years with a valid school email.',
  'Our trial attorneys have won over 500 cases.',
  'A 2-week trial separation ended in divorce.',
  'Free trial lessons available all week.',
  'Download the free app. No subscription needed.',
];
