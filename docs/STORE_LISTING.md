# Chrome Web Store listing

Copy-paste material for the Chrome Web Store developer dashboard. Upload `trial-clock-v<version>.zip` from `npm run zip` (or a GitHub Release), which is `dist/` with `manifest.json` at the root.

## Store listing tab

**Name**

```
Trial Clock
```

**Summary** (132 characters max; this is 117)

```
Catch a free trial on the sign-up page and get reminded before the first charge. No network requests, no site access.
```

**Category**: Productivity (Tools)

**Language**: English

**Description**

```
Signed up for a free trial? Trial Clock reminds you before it turns into a charge.

On the sign-up page, click the Trial Clock button and choose "Track a trial here". It reads the offer off the page, such as "7-day free trial, then $9.99/month", works out the date of the first charge, and shows you a form to check. Nothing is saved until you confirm.

• Pre-filled from the page: service name, trial length (days, weeks or months), price after the trial in $, €, £ and other currencies, start date and first charge date. Everything is editable.
• Correct date math: calendar months (a one-month trial from January 31 bills on February 28), month and year ends, and daylight saving time.
• Pricing pages with several plans: pick which plan you chose.
• Reminders 2 days before, 1 day before and the morning of the charge, or whenever you choose. Clicking a reminder opens the page where you cancel.
• A list of your trials, soonest charge first, with a countdown and buttons for "I cancelled", "Keeping it", edit and delete.
• Add to calendar: download any trial as an .ics file with the same reminders, so you're reminded even when Chrome is closed.
• An estimate of the charges you avoided by cancelling.
• Optional auto-detect (off by default): a small prompt on pages that look like a trial sign-up, with "Not now" and "Never on this site".
• Export and import your trials as JSON. Trials sync across computers signed in to the same Chrome profile.

Honest about its limits: Chrome extensions can only show reminders while Chrome is running. If Chrome was closed when a reminder was due, Trial Clock shows it the next time Chrome starts, as long as the charge date hasn't passed. For anything you can't miss, use the calendar export.

Private by design:
• No network requests at all. No analytics, no tracking, no ads, no remote code.
• No access to any website by default. It reads the current tab only when you click its button.
• Page text is read on your device and never stored. Only the details you confirm are saved, in Chrome's own storage.
• Auto-detect asks for access to all sites only if you turn it on, and gives it back when you turn it off.

Open source under the MIT license: https://github.com/c-tonneslan/trial-clock
```

### Images

Captured by `npm run e2e` from the unpacked extension in Chrome for Testing, using fixture pages for invented services. They are in [`docs/screenshots/`](screenshots/) at capture size and still need cropping or padding to the store's 1280×800 or 640×400 before upload; that step isn't automated yet.

| Store slot | Source | Shows |
| --- | --- | --- |
| Screenshot 1 | `screenshots/prompt.png` (2560×1600) | A sign-up page with the optional on-page prompt |
| Screenshot 2 | `screenshots/popup-form.png` | The confirm form pre-filled from the page |
| Screenshot 3 | `screenshots/popup-list.png` | The list of trials with countdowns and the avoided estimate |
| Screenshot 4 | `screenshots/options.png` | Options: reminders, auto-detect explanation, data |

**Icon**: `public/icons/icon-128.png`

**Homepage URL**: `https://github.com/c-tonneslan/trial-clock`

**Support URL**: `https://github.com/c-tonneslan/trial-clock/issues`

## Privacy practices tab

**Single purpose description**

```
Trial Clock records free trials the user signs up for, pre-filled from the sign-up page the user is on, and reminds the user before the first charge.
```

**Permission justifications**

`storage`

```
Saves the trials the user confirms (service name, site hostname, cancel page URL, start and charge dates, trial length and price) and the user's reminder settings in chrome.storage.sync so they follow the user to their other computers, falling back to chrome.storage.local if sync storage is full. chrome.storage.session briefly holds an offer found by the optional on-page prompt until the confirm form opens.
```

`alarms`

```
Schedules the reminders the user chose (by default 2 days before, 1 day before and the morning of each trial's charge date), plus an hourly check that shows reminders missed while the browser was closed and keeps the toolbar badge current.
```

`notifications`

```
Shows the reminder before a trial bills. The notification's buttons open the cancel page the user saved, or mark the trial as cancelled.
```

`activeTab`

```
When the user clicks the toolbar button and then "Track a trial here", the extension reads the visible text of that one tab to pre-fill the trial form (service name, trial length, price). This is the only way the extension reads pages unless the user turns on the optional auto-detect feature.
```

`scripting`

```
Used with activeTab to inject the script that collects the current tab's visible text when the user clicks "Track a trial here". If the user turns on the optional auto-detect feature (and grants the optional host permission), it is also used to register and unregister the detection content script.
```

Optional host permission `<all_urls>`

```
Only requested if the user turns on "Offer to track trials I come across" in the options, and removed when they turn it off. It lets a content script check pages the user visits for free-trial offers and show a small dismissible prompt. The page text is processed in the tab and is not stored or sent anywhere; only the offer details go to the extension if the user clicks "Remind me". Off by default.
```

**Remote code**

```
No, I am not using remote code. All JavaScript is bundled in the package, and the extension makes no network requests.
```

**Data usage**. Tick these:

- [x] **Website content**: when the user clicks "Track a trial here" (or, with auto-detect on, on pages they visit), the visible text of the page is read on the device to find a free-trial offer. It is not stored or transmitted; only the trial details the user confirms are saved, in the browser's own storage.

Leave every other category unticked. No personally identifiable information, authentication information, financial or payment information (the extension records a subscription's price as the user confirms it, not payment details), health, personal communications, location, web history or user activity is collected, and nothing leaves the device except through the user's own Chrome sync.

Then certify all three statements:

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases.
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL**: `https://github.com/c-tonneslan/trial-clock#privacy`

## Distribution tab

- Visibility: Public
- Regions: All regions
- Pricing: Free
