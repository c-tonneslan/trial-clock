// Injected into the active tab by the popup (chrome.scripting.executeScript
// with activeTab). It only defines a function; the popup calls it in a second
// executeScript and gets the snapshot back as the result.
import { collectSnapshot } from './collect';
import type { PageSnapshot } from '../core/snapshot';

declare global {
  var __trialClockCollect: (() => PageSnapshot) | undefined;
}

globalThis.__trialClockCollect = () => collectSnapshot(document);
