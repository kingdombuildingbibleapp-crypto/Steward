---
name: steward-browser
description: Operate real websites in a browser on Steward's own computer (computer use) - open pages, look at screenshots, click, type, read text - for tools that have no API. Includes a live hand-off so the person signs in or pays themselves while Steward never sees their password or card. Use only when the person's permission form has "Work in websites" on.
---

# Steward browser (computer use in your sandbox)

A real Chromium browser on your computer, driven by `steward_browser.py` in this skill's folder.
Logins persist for this chat in `/mnt/session/browser/`.

## Rules
- Use it only when `steward_permissions` says "Work in websites: yes".
- Never ask for, read out, type or store a password, one-time code or card number. When a site needs
  their sign-in (or payment), call `steward_request_signin`; when they allow it, run the
  `start_browser` command it gives you and send them the link. They do that part themselves on a live view.
- Before changing anything in a site (saving settings, publishing, deleting), record it with
  `steward_record_change` (plan → done with proof → undone if reversed). Take a screenshot before and after.
- Look at every screenshot you take (open it with your read tool) before deciding what to click.

## Commands (run with `python3 <skill folder>/steward_browser.py ...`)
- `open URL` - go to a page; prints title, URL and saves a screenshot path.
- `shot` - screenshot the current page (prints the path). Coordinates in screenshots are CSS pixels (1280x800).
- `click X Y` or `click --text "Sign in"` or `click --selector "button[type=submit]"`
- `type "text"` (types into the focused field) or `type "text" --selector "#search"`
- `key Enter` (also Tab, Escape, ArrowDown...)
- `scroll 600` (positive = down)
- `text` - the page's visible text (first 8000 characters)
- `links` - the links on the page
- `handoff --url URL --relay R --hand H --exp E --key K` - live view for their own sign-in or payment;
  returns when they tap "Hand back to Steward" (or after 20 minutes).

Screenshots go to `/mnt/session/outputs/screens/` so they can be shown as proof.
