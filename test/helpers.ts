import type { Block, Region } from '../src/core/snapshot';
import type { Trial } from '../src/core/types';

/** A block with sensible defaults: body text in main content. */
export function block(text: string, opts: { weight?: number; cta?: boolean; region?: Region } = {}): Block {
  return { text, weight: opts.weight ?? 0, cta: opts.cta ?? false, region: opts.region ?? 'main' };
}

export const h1 = (text: string) => block(text, { weight: 4 });
export const h2 = (text: string) => block(text, { weight: 3 });
export const button = (text: string) => block(text, { weight: 2, cta: true });
export const footer = (text: string) => block(text, { weight: -3, region: 'footer' });

let n = 0;
export function trial(over: Partial<Trial> = {}): Trial {
  n++;
  return {
    id: `t${n}`,
    service: `Service ${n}`,
    site: 'brindlecast.test',
    manageUrl: 'https://brindlecast.test',
    startDate: '2026-12-19',
    chargeDate: '2026-12-26',
    duration: { count: 7, unit: 'day' },
    price: { cents: 999, currency: 'USD', period: 'month' },
    status: 'active',
    createdAt: Date.UTC(2026, 11, 19, 15),
    updatedAt: Date.UTC(2026, 11, 19, 15),
    remindersSent: [],
    ...over,
  };
}
