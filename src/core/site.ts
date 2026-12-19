// Turns a page's metadata into a service name and a default manage URL.

const SUBDOMAIN_NOISE = /^(?:www\d?|app|apps|account|accounts|signup|sign-up|join|my|billing|checkout|secure|get|try|start|auth|login|id|pay|store|shop)$/i;
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'ac', 'edu', 'ltd', 'plc', 'ne', 'or']);

/** "app.brindlecast.example" -> "brindlecast", "shop.fernwick.co.uk" -> "fernwick". */
export function siteLabel(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (/^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) return host;
  const parts = host.split('.');
  while (parts.length > 2 && SUBDOMAIN_NOISE.test(parts[0]!)) parts.shift();
  const n = parts.length;
  if (n >= 3 && parts[n - 1]!.length === 2 && SECOND_LEVEL.has(parts[n - 2]!)) return parts[n - 3]!;
  return parts[n - 2] ?? parts[0]!;
}

function squash(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const GENERIC = /\b(?:home|homepage|pricing|plans?|sign\s?up|log\s?in|sign\s?in|register|create\s+(?:an?|your)\s+account|free\s+trial|start\s+(?:your\s+)?(?:free\s+)?trial|get\s+started|subscribe|subscription|checkout|join|welcome|official\s+(?:site|website)|try\s+(?:it\s+)?(?:for\s+)?free)\b/i;

function capitalize(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

function clean(s: string | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

export interface SiteMeta {
  hostname: string;
  title?: string;
  siteName?: string;
  appName?: string;
}

/**
 * Best guess at the service's name: og:site_name, then application-name,
 * then the part of the title that matches the domain, then a non-generic
 * part of the title, then the domain itself.
 */
export function guessServiceName(meta: SiteMeta): string {
  const label = siteLabel(meta.hostname);
  for (const candidate of [meta.siteName, meta.appName]) {
    const c = clean(candidate);
    if (c && c.length <= 40) return c;
  }
  const parts = clean(meta.title)
    .split(/\s+[|\-–—·•»]\s+|\s*[|·•»]\s*|:\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const labelKey = squash(label);
  if (labelKey.length >= 3) {
    const exact = parts.find((p) => squash(p) === labelKey);
    if (exact) return exact;
    const containing = parts.filter((p) => squash(p).includes(labelKey) && p.length <= 40);
    if (containing.length) return containing.sort((a, b) => a.length - b.length)[0]!;
  }
  const nonGeneric = parts.filter((p) => !GENERIC.test(p) && p.length <= 30);
  if (nonGeneric.length) return nonGeneric[nonGeneric.length - 1]!;
  return capitalize(label);
}

/** The page's origin, which is where most services keep the account and cancel pages. */
export function defaultManageUrl(pageUrl: string): string {
  try {
    const u = new URL(pageUrl);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : '';
  } catch {
    return '';
  }
}

/** Hostname without a leading "www.", used for "never ask here" and "already tracking". */
export function siteKey(pageUrl: string): string {
  try {
    return new URL(pageUrl).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
