// Thin wrappers around chrome.* shared by the popup, options page, content
// script and service worker. Logic lives in src/core; this file only wires it up.
import type { Candidate } from '../core/detect';
import type { Draft } from '../core/draft';
import { TrialStore } from '../core/store';

export function store(): TrialStore {
  return new TrialStore({ sync: chrome.storage.sync, local: chrome.storage.local });
}

/** Messages to the service worker, and what each one answers. */
export type Request =
  | { type: 'should-prompt'; site: string }
  /** From the on-page prompt. The worker takes site and manage URL from the sender tab, not from the message. */
  | { type: 'open-draft'; service: string; candidates: Candidate[] }
  | { type: 'take-draft' }
  | { type: 'snooze-site'; site: string }
  | { type: 'never-ask'; site: string }
  | { type: 'test-notification' };

export interface Responses {
  'should-prompt': { prompt: boolean };
  'open-draft': { ok: boolean };
  'take-draft': { draft: Draft | null };
  'snooze-site': { ok: boolean };
  'never-ask': { ok: boolean };
  'test-notification': { ok: boolean };
}

export function send<R extends Request>(req: R): Promise<Responses[R['type']]> {
  return chrome.runtime.sendMessage(req) as Promise<Responses[R['type']]>;
}

/** The optional permission auto-detect needs. */
export const ALL_SITES: chrome.permissions.Permissions = { origins: ['<all_urls>'] };

export const DETECT_SCRIPT_ID = 'trial-clock-detect';
