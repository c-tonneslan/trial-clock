// Second holdout corpus: written after "Handle phrasings the holdout corpus
// missed", once holdout.ts had been used for fixes and stopped being blind.
// Scored once and reported as-is; not used for tuning.
import type { PositiveCase } from './corpus';
import type { Duration, Period } from '../../src/core/types';

const d = (count: number, unit: Duration['unit']): Duration => ({ count, unit });
const p = (cents: number, currency: string, period?: Period) => ({ cents, currency, period });

export const holdout2Positives: PositiveCase[] = [
  { text: 'Start a free 14-day trial of Cobblestone CRM', duration: d(14, 'day'), price: null },
  { text: 'Your first 7 days cost nothing. After that, $10.99 per month.', duration: d(7, 'day'), price: p(1099, 'USD', 'month') },
  { text: '1 month free, then €9.99/mo. Cancel anytime in your account settings.', duration: d(1, 'month'), price: p(999, 'EUR', 'month') },
  { text: 'Get a full month free when you join today', duration: d(1, 'month'), price: null },
  { text: 'TRY 3 MONTHS FREE', duration: d(3, 'month'), price: null },
  { text: 'Start your 30-day trial. Billed at $199/year after your trial ends.', duration: d(30, 'day'), price: p(19900, 'USD', 'year') },
  { text: 'Try us free for 10 days.', duration: d(10, 'day'), price: null },
  { text: 'Two-week free trial included. $6/month thereafter.', duration: d(2, 'week'), price: p(600, 'USD', 'month') },
  { text: 'Free trial lasts 14 days, then you’ll be charged £3.99 every month.', duration: d(14, 'day'), price: p(399, 'GBP', 'month') },
  { text: 'Enjoy 30 days of Velvetine+ on us. $7.99/month after.', duration: d(30, 'day'), price: p(799, 'USD', 'month') },
  { text: 'Get your first 2 weeks for $0. Plans from $8/week after.', duration: d(2, 'week'), price: p(800, 'USD', 'week') },
  { text: 'Sign up for a free 7 day trial — cancel before it ends and you won’t be charged.', duration: d(7, 'day'), price: null },
  { text: 'Kestrel VPN: 30 days free, then $4.99/month billed every 12 months', duration: d(30, 'day'), price: p(5988, 'USD', 'year') },
  { text: 'Try Premium for 3 months for free', duration: d(3, 'month'), price: null },
  { text: '14 days free trial, no obligations. Then 12,50 € monthly.', duration: d(14, 'day'), price: p(1250, 'EUR', 'month') },
  { text: 'Unlock 6 months free with the annual plan trial, then $59.88 per year.', duration: d(6, 'month'), price: p(5988, 'USD', 'year') },
  { text: 'Start a 7-day trial for free and cancel anytime', duration: d(7, 'day'), price: null },
  { text: 'Free 1 month trial, then $15/mo', duration: d(1, 'month'), price: p(1500, 'USD', 'month') },
  { text: 'Free for 7 days — after your trial, it’s just $2.99 a week.', duration: d(7, 'day'), price: p(299, 'USD', 'week') },
  { text: 'Get the first 30 days for free.', duration: d(30, 'day'), price: null },
];

export const holdout2Negatives: string[] = [
  'Free standard shipping for 30 days with code SHIPFREE.',
  'Satisfaction guaranteed: try it for 60 days or your money back.',
  'Upgrade to annual and get 3 months free.',
  'Your free trial ends tomorrow. Add a payment method to keep access.',
  'The 4-week trial of the new bus route starts Monday.',
  'Get 3 months free when you refer a friend.',
  'Free pickup within 7 days.',
  'Rated 4.8 by 2,000 customers. Plans from $9/month.',
  'This promo code is free to use for 30 days after purchase.',
  'Free tier: 2 projects, forever.',
  'A 6-week randomized trial in 120 adults.',
  'Join the free webinar: 45 minutes on budgeting.',
  'Free extended warranty for 2 years.',
  'Return within 30 days, free of charge.',
  'Each month, 3 free articles.',
];
