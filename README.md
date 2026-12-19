<p align="center">
  <img src="assets/icon.svg" width="88" height="88" alt="Trial Clock icon">
</p>

<h1 align="center">Trial Clock</h1>

<p align="center">
  <b>Catch a free trial on the sign-up page, and get reminded before it bills.</b>
</p>

<p align="center">
  <a href="https://github.com/c-tonneslan/trial-clock/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/c-tonneslan/trial-clock/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-v3-4c1">
  <img alt="No network requests" src="https://img.shields.io/badge/network%20requests-none-4c1">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

Trial Clock is a Chrome extension for the moment you sign up for a free trial. Click its toolbar button on the sign-up page and it reads the offer off the page ("7-day free trial, then $9.99/month"), works out the date of the first charge, and shows you a form to confirm. After that it reminds you 2 days before, 1 day before, and the morning of the charge, and the reminder opens the page where you cancel. It makes no network requests and asks for no access to any website by default.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/popup-form.png" alt="Popup form pre-filled from a sign-up page: Brindlecast, 7 days, $9.99 per month, first charge Dec 26"></td>
    <td width="50%"><img src="docs/screenshots/popup-list.png" alt="Popup list: three active trials with countdowns, one cancelled trial in history, and an estimate of charges avoided"></td>
  </tr>
  <tr>
    <td align="center"><sub>"Track a trial here" on a sign-up page: everything is pre-filled and editable</sub></td>
    <td align="center"><sub>Active trials, soonest charge first</sub></td>
  </tr>
</table>

![Optional on-page prompt in the corner of a sign-up page: "Looks like a 7-day free trial, then $9.99/mo."](docs/screenshots/prompt.png)

<sub>All screenshots are real: they were captured by the end-to-end test (`npm run e2e`) with the unpacked extension loaded in headless Chrome for Testing 160, on 2026-12-19. The sites are fixture pages for invented services (Brindlecast, Fernwick Fitness, Hollowpine Cloud, Tumbleweed Outfitters) served from `e2e/fixtures/`. The list screenshot renders the popup page in a tab at popup width so the whole list fits; the form screenshot is the real toolbar popup.</sub>

## Why this exists

A free trial that needs a card is designed so that doing nothing means paying. The one moment you're guaranteed to see the terms, the length and the price is the sign-up page, and that's also the moment you're least likely to stop and put a reminder in a calendar.

A reminder you set up later starts from a blank form: you type the name, work out the date yourself, and try to remember what it will cost. Trial Clock starts from the page you're already on, while the terms are in front of you. It does the date math (calendar months, month ends, time zones), keeps the cancel link, and reminds you while there's still time to act. It's also honest about what a browser extension can't do: Chrome only fires reminders while it's running, so every trial can be exported to your calendar as well.

## How it works

1. **On a sign-up page, click the toolbar button, then "Track a trial here".** Chrome's `activeTab` permission lets the extension read that one tab, once, because you clicked. A small script collects the visible text, the popup runs the parser on it, and the form opens pre-filled: service name, trial length, price after the trial, start date (today), first charge date, and a cancel page (the site's origin until you paste a better one). The form shows the sentence each value came from. Nothing is saved until you click **Save reminder**.
2. **Reminders.** Saving schedules `chrome.alarms` for each lead time (2 days and 1 day before, and the morning of, at 9:00 local time by default; you can pick 7, 3, 2, 1 and 0 days and the hour). Each alarm shows a notification with **Open cancel page** and **I cancelled it** buttons.
3. **The list.** The popup lists active trials soonest first with a countdown ("Bills tomorrow", "Bills in 7 days"), and buttons for **I cancelled**, **Keeping it**, **Calendar** (an `.ics` download), **Edit** and **Delete**. The toolbar badge counts trials that bill within 3 days. Resolved trials move to History, and the popup shows an estimate of charges avoided.
4. **Optional auto-detect.** Off by default. Turn it on in the options and Trial Clock asks Chrome for access to all sites, then shows a small prompt when a page you visit looks like a trial sign-up. See [Auto-detect and the permission it needs](#auto-detect-and-the-permission-it-needs).

### Reminders need Chrome to be running

Chrome only fires extension alarms while the browser is open. Trial Clock handles the gaps as well as an extension can, and says so in the popup, the form and the options page:

- **Chrome was closed when a reminder was due:** on the next start (and on an hourly check), you get one "Reminder missed while Chrome was closed" notification per trial, as long as the charge day hasn't ended. Reminders that were already in the past when you saved the trial or changed the lead times don't count as missed, so saving a trial never fires a burst of notifications.
- **Alarms lost on an extension update or browser restart:** every alarm is rebuilt from storage on install, update and startup. The e2e test wipes all alarms, restarts the browser and checks they come back.
- **The computer is off on the day:** nothing Chrome can do. That's what **Calendar** is for.
- **The OS blocks Chrome's notifications** (common on macOS): the options page has a **Send a test notification** button and says where to look.
- **When the charge happens:** services bill at different times on the charge day, often at the same time of day you signed up. That's why the defaults remind you 2 days and 1 day ahead, not just on the day.

**Calendar export.** Each trial downloads as an `.ics` file: an all-day event on the charge date (floating `DATE` values, so it lands on the same calendar day in any time zone) with one `VALARM` per lead time at your reminder hour, e.g. `TRIGGER:-P1DT15H` for 9:00 two days before. Text is escaped and lines are folded at 75 octets (counting UTF-8 bytes, never splitting a character) per RFC 5545. [`src/core/ics.ts`](src/core/ics.ts), tests in [`test/ics.test.ts`](test/ics.test.ts).

### Date math

The charge date is the start date plus the trial length, on the calendar, with no clock time involved ([`src/core/dates.ts`](src/core/dates.ts)):

| Trial | Start | First charge | Rule |
| --- | --- | --- | --- |
| 7 days | Dec 19, 2026 | Dec 26, 2026 | days and weeks are added on UTC dates, so a DST change can't shift them |
| 14 days | Dec 28, 2026 | Jan 11, 2027 | crosses the year end |
| 1 month | Jan 31, 2026 | Feb 28, 2026 | calendar months, clamped to the end of a shorter month |
| 1 month | Jan 31, 2028 | Feb 29, 2028 | leap year |
| 3 months | Nov 30, 2026 | Feb 28, 2027 | the clamp only applies to the final month |
| 1 year | Feb 29, 2028 | Feb 28, 2029 | |

Reminder times are wall-clock times: "9:00 the day before" is built from local date parts, so it stays 9:00 across a DST change (the tests run in `America/New_York` and cross both 2026 changes; the gap between the "day before" and "morning of" reminders over Mar 8, 2026 is 23 hours). You can edit the charge date by hand, and the form then stops recomputing it.

## How detection works

The parser is in [`src/core/parse.ts`](src/core/parse.ts) and the page-level ranking in [`src/core/detect.ts`](src/core/detect.ts). Both are pure TypeScript with no `chrome.*` calls and are covered by 190 unit tests.

### 1. Reading the page

The collector ([`src/content/collect.ts`](src/content/collect.ts)) walks the visible text and groups it into blocks: one per heading, paragraph, list item, button, table cell or other block-level element. Hidden elements, `aria-hidden`, scripts, form fields and code are skipped; it stops at 1,500 blocks or 60,000 characters. Each block gets a prominence weight:

| Block | Weight |
| --- | ---: |
| `h1` / `h2` / `h3` / `h4-h6` | +4 / +3 / +2 / +1 |
| font size ≥ 28px / ≥ 20px | +2 / +1 |
| button, `role="button"`, or a link with a `btn`/`button`/`cta` class | +2 |
| bold body text | +0.5 |
| inside `footer` or `nav` / `aside` | −3 / −1 |

capped at 6. It also reads `og:site_name`, `application-name` and the title for the service name.

### 2. Finding a trial length

A duration only counts when it's attached to trial language. A bare "30 days" never matches. Numbers can be digits or words ("a", "two-week", "twenty-one day"); units are days, weeks, months and years, with common abbreviations. The patterns:

| Pattern | Examples |
| --- | --- |
| N-unit trial | "7-day free trial", "30 day trial", "14-day risk-free trial", "1-month Premium trial" |
| trial for/of N | "free trial for 14 days", "trial period of 30 days", "Free trial (7 days)", "trial lasts 7 days" |
| free for N | "try free for 14 days", "free for the first 3 months", "free for a whole month", "at no cost for 14 days" |
| N free | "30 days free", "first 3 months free", "2 months on us", "first 14 days are on the house", "1 month for $0" |
| other forms | "3 free months", "first month free", "your free week", "30 days of free access", "14 days of Pro, free", "$0 for 14 days", "pay nothing for 30 days", "Start free - 7 days" |

Every match is then checked against its sentence and the text around it, and dropped if it is:

- **a medical or legal trial:** the sentence mentions clinical, placebo, patients, participants, jury, court, lawyer, attorney, defendant, verdict, drug or vaccine;
- **a trial that already happened:** "ran a 6-month trial", "after a 2-week trial" (only when the match has no "free");
- **an expired trial:** "your 14-day trial has ended";
- **shipping, returns or a guarantee:** "7 days free returns", or, for matches without the word "trial", any sentence about shipping, delivery, returns, warranty or a money-back guarantee; "risk-free for 30 days" is a money-back period, not a trial;
- **an annual-billing discount:** "2 months free with annual billing", "pay annually and get 2 months free";
- **a referral reward:** "2 months free for every friend you refer";
- **a physical product you send back:** "100-day sleep trial … return it for a full refund";
- **not a subscription trial:** "trial separation", "trial run", "trial lessons".

Lengths over 366 days, 52 weeks, 24 months or 3 years are ignored.

### 3. Finding the price after the trial

Prices are read with `$`, `US$`, `CA$`, `A$`, `€`, `£`, `¥`, `₹`, ISO codes before or after the amount (`USD 1,299.00`, `9,99 €`, `CHF 9.90`), decimal commas, and thousands separators of either kind. The billing period comes from what follows: `/mo`, `per month`, `a month`, `monthly`, `/yr`, `per annum`, `billed annually`, `/user/month`, `per week`, `per quarter`. "$8/mo billed annually" is turned into the yearly charge ($96/yr), and the form says it was computed.

Each price is scored: +2 if it has a period, +3 if "then", "after", "renews at", "billed", "afterwards" or similar comes before it, +3 if "after your trial", "thereafter" or "until you cancel" follows it, −4 after "save", "off", "was", "regularly", "from", "up to", and −4 if it's an intro price ("$1 for 7 days"). Only prices scoring 2 or more are used. The one picked is the best score, preferring the same sentence as the trial, then the nearest, then prices after the trial mention over ones before it.

If the block with the trial has no price ("Every plan starts with a 14-day free trial" above the plan cards), up to 3 distinct prices from the next 12 blocks (and the one before) become separate offers, so you can pick your plan.

### 4. Ranking offers on the page

Each offer gets a score:

```
3 if "trial" is in the match or its sentence, else 2
+ the block's weight (table above)
+ 2 if a button within 3 blocks says start, try, get, claim, join, subscribe, free or trial
+ 1 if a price was found
+ 0.5 for each repeat of the same offer elsewhere on the page (up to +1.5)
```

Offers with the same length and price are merged, keeping the most prominent copy, and a copy without a price folds into one with a price. The popup pre-fills the top offer and, when there are several, shows a menu of up to 5. On the Brindlecast fixture the hero `h1` scores 3 + 6 + 2 + 1 = 12 (trial word, 46px `h1`, "Start free trial" button below it, price in the next paragraph), and the footer's "30-day money-back guarantee" never matches at all.

**The on-page prompt only appears at a score of 4 or more.** A passing mention in an article ("most services offered a 30-day free trial", score 3) or a trial line in the footer (−3) doesn't trigger it. The popup shows lower-scoring matches too, since you asked, but labels them "Possible match, please check it". If the page says "no credit card required", the form notes that the trial may simply end without billing.

### 5. Measured accuracy

Three hand-written corpora, all for invented services, in [`test/fixtures/`](test/fixtures/). A detection counts as correct when the top offer has the right length; a price counts as correct only when amount, currency and period all match (including correctly finding no price). `npm run corpus` prints these numbers and every failure.

| Corpus | Offers / look-alikes | Duration precision | Duration recall | Price exact |
| --- | --- | ---: | ---: | ---: |
| Development (written alongside the parser) | 79 / 51 | 100% | 100% | 79 / 79 |
| Holdout 1, scored once on the frozen parser | 30 / 25 | **88.5%** (23/26) | **76.7%** (23/30) | 23 / 23 |
| Holdout 1, after fixing what it found (no longer blind) | 30 / 25 | 100% | 100% | 30 / 30 |
| Holdout 2, written after those fixes, scored once (blind) | 20 / 15 | **90.5%** (19/21) | **95.0%** (19/20) | 17 / 19 |

The bold rows are the honest ones. The development set measures regressions, not real-world accuracy: I wrote it while writing the parser. Holdout 1 was written after freezing the parser and scored once; its misses ("on the house", "pay nothing for 30 days", "your free week") and false positives (a mattress sleep trial, a referral reward, "trial separation") led to the rules above, which is why it's no longer blind. Holdout 2 was written after that and has not been tuned on. Its failures, left unfixed:

- missed "Your first 7 days cost nothing";
- false positives on "The 4-week trial of the new bus route" and "A 6-week randomized trial in 120 adults";
- price missed in "Get your first 2 weeks for $0. Plans from $8/week after." ("from" scores the price down);
- "billed every 12 months" read as monthly.

All three corpora are English, short and clean. Real pages are messier, so treat these as an upper bound. The unit tests pin each holdout's numbers as a floor so they can't silently get worse.

## Auto-detect and the permission it needs

The manifest requests `storage`, `alarms`, `notifications`, `activeTab` and `scripting`, and **no host permissions**. Out of the box Trial Clock can't read any website; it can read the current tab only after you click its toolbar button, and only that tab.

Auto-detect needs to read pages you haven't clicked on, so it needs `<all_urls>`, which the manifest lists under `optional_host_permissions`. Turning it on in the options calls `chrome.permissions.request`, and Chrome shows its standard dialog: "Read and change all your data on all websites". That wording is fixed by Chrome and is broader than what the extension does, but the permission does technically allow it, and you should weigh it that way.

What happens with it granted:

1. The service worker registers one content script (`detect.js`) for `http://*/*` and `https://*/*` with `chrome.scripting.registerContentScripts`.
2. On each page, before reading anything, the script asks the service worker whether to look: auto-detect still on, site not on your never-ask list, not snoozed this session, not a site you're already tracking.
3. Only then does it read the visible text, run the parser locally, and, if the top offer scores 4 or more, show a small card in the bottom-right corner (shadow DOM, doesn't take focus, Escape closes it): **Remind me**, **Not now** (snoozes the site until the browser restarts), or **Never on this site**.
4. **Remind me** sends only the parsed offers (length, price, the matched sentence) to the extension, which opens the same confirm form in a small window. The site and cancel URL are taken from the tab Chrome says sent the message, not from the page, so a page can't redirect your reminder.

Turning auto-detect off unregisters the script and calls `chrome.permissions.remove`. If you revoke the permission from `chrome://extensions` instead, the setting turns itself off. The switch is per device, since permissions are granted per Chrome profile per machine; the never-ask list syncs.

## Privacy

- **No network requests, at all.** No analytics, no telemetry, no error reporting, no remote code, no server. The ESLint config forbids `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `eval` and `new Function` in the source.
- **No host permissions by default**, as described above. The e2e test asserts that the installed extension has no host permissions and no granted origins.
- **Page text is read locally and never stored.** The snapshot lives in memory until the form is pre-filled. Only the fields you confirm are saved: service name, site hostname, cancel URL, dates, length and price.
- **Storage.** Trials and reminder settings are in `chrome.storage.sync`, one key per trial, so they follow you to other computers signed in to the same Chrome profile with sync on; that copy is held by Google as part of your Chrome sync data. If sync storage fills up (Chrome allows 100 KB), Trial Clock moves everything to `chrome.storage.local` on that computer and the options page says so; the copy in sync is left alone so your other computers don't lose it. A draft from the on-page prompt is held in `chrome.storage.session` (memory only) until the form opens.
- **Export and import** are plain JSON files on your machine. Imports are validated field by field and merged by id, keeping whichever copy was edited last.

See [docs/STORE_LISTING.md](docs/STORE_LISTING.md) for the justification of each permission as submitted to the Chrome Web Store.

## Install

### From source

```sh
git clone https://github.com/c-tonneslan/trial-clock.git
cd trial-clock
npm ci
npm run build        # outputs dist/
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `dist/`. Pin the extension so the toolbar button is visible. Requires Chrome 116 or newer; other Chromium browsers with Manifest V3 should work but are untested.

## Architecture

```mermaid
flowchart LR
  subgraph Tab["Sign-up page"]
    C["collect.js<br/>(injected on click via activeTab)"]
    D["detect.js + prompt<br/>(only if auto-detect is on)"]
  end
  subgraph Ext["Extension"]
    P["Popup<br/>list · confirm form · .ics"]
    SW["Service worker<br/>alarms · notifications · badge<br/>registers detect.js"]
    O["Options<br/>reminders · auto-detect · export/import"]
    Core["src/core (pure TypeScript)<br/>parse · detect · dates · schedule · ics · store · validate"]
    S[("chrome.storage.sync<br/>(local if sync is full)")]
  end

  P -- "executeScript" --> C
  C -- "snapshot (in memory)" --> P
  D -- "should-prompt / open-draft" --> SW
  SW -- "opens confirm window" --> P
  P -- "save trial" --> S
  O --> S
  S -- "onChanged: rebuild alarms" --> SW
  P & SW & O & D --> Core
```

- **`src/core/`** holds all logic and has no `chrome.*` dependency. Storage takes its areas as a parameter and is tested against a fake that enforces Chrome's real sync quotas.
- **`src/background/`** never keeps state in memory. Every event re-reads storage, alarms are rebuilt on install, update and startup, and any storage change (including one synced from another computer) reschedules. Work runs through a one-at-a-time queue so an alarm firing during the startup catch-up can't notify twice.
- **`src/popup/`**, **`src/options/`** and **`src/content/`** are thin UI over core.

**Bundler: esbuild**, same setup as my other extensions: one ES-module service worker and IIFE bundles for everything injected into pages ([`scripts/build.mjs`](scripts/build.mjs)).

## Development

| Command | What it does |
| --- | --- |
| `npm run build` | Bundle into `dist/` |
| `npm run watch` | Rebuild on change |
| `npm test` | Vitest unit tests (190), run in `America/New_York` |
| `npm run corpus` | Precision/recall on the three corpora, with every failure listed |
| `npm run lint` / `npm run typecheck` | ESLint, `tsc --noEmit` (strict) |
| `npm run check` | All four of the above plus the build |
| `npm run e2e` | Build, then run the end-to-end check below (about 30 seconds) |
| `npm run store-images` | Build, then capture the Chrome Web Store screenshots and promo tiles into `docs/store/` (see [docs/STORE_LISTING.md](docs/STORE_LISTING.md#images)) |
| `npm run icons` | Re-rasterize `assets/icon.svg` into `public/icons/` |
| `npm run zip` | Package `dist/` as `trial-clock-v<version>.zip` |

**End-to-end test** ([`e2e/run.mjs`](e2e/run.mjs)). Launches Chrome for Testing in new headless mode with `dist/` loaded, maps `*.test` to a local server serving the fixture sites, and checks 35 things, including:

- the installed manifest has no host permissions and nothing is granted;
- the real toolbar popup (opened with Puppeteer's `triggerExtensionAction`, which grants `activeTab` the same way a click does) pre-fills Brindlecast as 7 days, $9.99/month, charge in 7 days; offers all three Fernwick plan prices; reads Hollowpine as €4.99/month with a calendar-month charge date; and finds nothing on the Tumbleweed shop page full of look-alikes;
- nothing is stored until Save, and then `chrome.alarms` holds exactly the 2-day, 1-day and same-day reminders at 9:00 local;
- the list order, countdowns, badge count, avoided estimate and `.ics` download (read back from disk);
- alarms come back after they're wiped and the browser restarts;
- auto-detect: off by default, registers the script when turned on, shows the prompt on Brindlecast, Hollowpine and Fernwick but not on Tumbleweed or an already-tracked site, "Remind me" opens a pre-filled form with the cancel URL taken from the tab, "Never on this site" and "Not now" work, and turning it off unregisters the script.

One compromise: headless Chrome can't click "Allow" on the permission dialog, so the auto-detect half runs on a copy of `dist/` whose manifest grants `<all_urls>` up front. Everything after the dialog runs unmodified, but the dialog itself is only tested by hand.

**CI** runs lint, typecheck, tests and build on every push and PR. Pushing a `v*` tag runs the same checks and attaches the zip to a GitHub Release. The e2e test isn't in CI (it needs Chrome for Testing).

## Limitations

- **Reminders depend on Chrome running**, as described above. Use the calendar export for anything you can't afford to miss.
- **English only.** The parser knows English phrasing. Prices in other currencies are read, but "9,99 € / Monat" gets a price with no period.
- **Detection is pattern-based**, so it misses phrasings it hasn't seen and can be fooled by unusual ones (see the holdout failures above). Everything is shown in an editable form before it's saved, and the prompt needs a fairly confident match.
- **The cancel page defaults to the site's home page.** Sites rarely link their cancel page from the sign-up page, so paste the account or billing URL if you know it.
- **"Charges avoided" is an estimate:** one billing period at the price you entered, for each trial you marked cancelled, per currency with no exchange rates. It assumes you'd have paid at least once.
- **Charge time of day isn't known.** Trial Clock works in calendar days; a service may bill early on the charge day.
- **Trials started in a mobile app or another browser** have to be added by hand.
- **Sync limits.** Chrome sync storage holds about 200 trials. Beyond that the data moves to local storage on that computer only.
- **Pages that render the offer late** are re-checked 2.5 and 6 seconds after load by the prompt; offers that appear later than that (after a click, say) need the toolbar button.

## License

[MIT](LICENSE).
