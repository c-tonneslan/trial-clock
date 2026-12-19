import { describe, expect, it } from 'vitest';
import { defaultManageUrl, guessServiceName, isHttpUrl, siteKey, siteLabel } from '../src/core/site';

describe('siteLabel', () => {
  it.each([
    ['brindlecast.test', 'brindlecast'],
    ['www.brindlecast.test', 'brindlecast'],
    ['app.brindlecast.example', 'brindlecast'],
    ['signup.app.fernwick.com', 'fernwick'],
    ['shop.fernwick.co.uk', 'fernwick'],
    ['fernwick.com.au', 'fernwick'],
    ['music.mossgrove.io', 'mossgrove'],
    ['localhost', 'localhost'],
    ['127.0.0.1', '127.0.0.1'],
  ])('%s -> %s', (host, label) => expect(siteLabel(host)).toBe(label));
});

describe('guessServiceName', () => {
  it('prefers og:site_name, then application-name', () => {
    expect(guessServiceName({ hostname: 'x.test', siteName: 'Brindlecast', title: 'Whatever' })).toBe('Brindlecast');
    expect(guessServiceName({ hostname: 'x.test', appName: '  Fernwick  Fitness ' })).toBe('Fernwick Fitness');
  });

  it('ignores a site name that is really a sentence', () => {
    expect(guessServiceName({ hostname: 'hollowpine.test', siteName: 'x'.repeat(41), title: 'Hollowpine Cloud' })).toBe('Hollowpine Cloud');
  });

  it('picks the title segment that matches the domain', () => {
    expect(guessServiceName({ hostname: 'brindlecast.test', title: 'Start your free trial | Brindlecast' })).toBe('Brindlecast');
    expect(guessServiceName({ hostname: 'www.hollowpine.test', title: 'Pricing – Hollowpine Cloud Storage' })).toBe('Hollowpine Cloud Storage');
    expect(guessServiceName({ hostname: 'mossgrove.test', title: 'Mossgrove Music: Try 1 month free' })).toBe('Mossgrove Music');
  });

  it('falls back to a non-generic title segment, then the domain', () => {
    expect(guessServiceName({ hostname: 'go.example.test', title: 'Sign up · Larkspur' })).toBe('Larkspur');
    expect(guessServiceName({ hostname: 'quarrylane.test', title: 'Start your free trial' })).toBe('Quarrylane');
    expect(guessServiceName({ hostname: 'quarrylane.test' })).toBe('Quarrylane');
  });
});

describe('URLs', () => {
  it('defaults the manage URL to the origin', () => {
    expect(defaultManageUrl('https://app.brindlecast.test/signup?plan=pro#x')).toBe('https://app.brindlecast.test');
    expect(defaultManageUrl('chrome://extensions')).toBe('');
    expect(defaultManageUrl('not a url')).toBe('');
  });

  it('siteKey drops www and lowercases', () => {
    expect(siteKey('https://WWW.Brindlecast.test/x')).toBe('brindlecast.test');
    expect(siteKey('garbage')).toBe('');
  });

  it('isHttpUrl only accepts http(s)', () => {
    expect(isHttpUrl('https://a.test')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('ftp://a.test')).toBe(false);
  });
});
