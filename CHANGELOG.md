# Changelog

## 0.1.0 (unreleased)

- First version.
- **Track a trial here**: reads the current tab on click (activeTab), pre-fills service name, trial length, price after the trial, start and charge dates, and a cancel page. Multi-plan pages offer each plan's price. Nothing is saved until you confirm.
- **Reminders** with `chrome.alarms` and notifications at chosen lead times (default 2 days, 1 day and the morning of, at 9:00). Alarms are rebuilt from storage on install, update and startup; reminders missed while Chrome was closed are shown once on the next start, until the charge day ends.
- **Calendar export** per trial as an RFC 5545 `.ics` with one `VALARM` per lead time.
- **List** sorted by urgency with countdowns, cancelled/kept/edit/delete, history with undo, a badge for trials billing within 3 days, and an estimate of charges avoided.
- **Optional auto-detect**, off by default, behind the optional `<all_urls>` permission: a small prompt on likely trial sign-ups, with "Not now" and "Never on this site".
- **Storage** in `chrome.storage.sync`, one key per trial, falling back to local storage if sync is full. JSON export and validated import.
- Parser measured on three corpora; see [How detection works](README.md#how-detection-works).
