# Steward privacy policy

Last updated: November 29, 2026

Steward is a plugin for Claude that looks after websites: it checks them on a schedule, fixes what its owner authorizes, and keeps a record of what it did. This page explains what information Steward handles, where that information is kept, and who can see it.

## The short version

- Steward keeps its records in **your own** Claude account and **your own** hosting account. The people who publish Steward have no copy of them.
- Steward never stores passwords, card numbers or bank details.
- Steward sends nothing to any third party apart from your own hosting provider, and services you choose to connect.

## What Steward handles

| Information | Why | Where it's kept |
|---|---|---|
| Your websites' addresses and status (up, down, response time) | To check that your sites work | Your private Steward console, an artifact in your Claude account |
| Your hosting account's site list and settings (for example, whether a site requires a login) | To find your sites and fix access problems you've authorized | Read from your host when needed. Results are saved in your console |
| Check-in reports, the actions log, tasks and promises | So you can see what Steward did, why, and how to undo it | Your console |
| Your signed authorization (the permissions you choose, your typed name, the date, and your browser's time zone) | So Steward acts only within what you've allowed | Your console. Only you, as the console's owner, can change it |
| A short profile of your goals and preferences | So Steward's work matches what you want | Your console, written only from things you've said |
| Watchdog results (the last 72 hourly checks) | To keep checking your sites between Claude check-ins | Your own hosting account, if you choose to install the watchdog |

## What Steward never handles

- **Passwords.** Steward never asks for a password in chat or on a page.
- **Payment details.** Card and bank details stay in your own devices' wallets and password managers. Steward can prepare a purchase for you, but you complete every payment yourself.
- **Keys and tokens it can read.** When Steward needs an API key, you enter it in Claude's secure credential form or connect the service as a claude.ai connector. The key is stored in your Claude environment and added to requests by the network. Steward can use it but never sees its value, and never writes it to the console, memory or chat.

## Who can see your information

- **You.** Your console is private to you unless you share it from its Share menu. Anyone you share it with can see its records. Only you can change the authorization and tasks.
- **Anthropic.** Steward runs inside Claude, so Anthropic's own privacy policy covers Claude itself, including your conversations and artifacts: https://www.anthropic.com/legal/privacy
- **Your hosting provider.** Steward reads from and, when you authorize it, writes to your hosting account through the provider's API. The provider's own privacy policy applies to that account.
- **Nobody else.** Steward's publishers do not receive your data, and Steward contains no analytics, tracking or advertising.

## Where Steward sends requests

- Your hosting provider's API (Netlify today), to read and, when you've authorized it, change your sites' settings.
- Your own websites' public addresses, to check that they load.
- Services you choose to connect yourself (for example, a texting service for alerts), only for the purpose you connected them for.

## Keeping and deleting your information

Your records stay in your console and your hosting account until you delete them. To stop Steward and remove everything:

1. On your console's Authorization page, choose **Revoke all**. Steward then only reports and changes nothing.
2. Delete the Steward check-in from your scheduled tasks in Claude.
3. Delete the console artifact from your claude.ai artifacts.
4. If you installed the watchdog, delete the watchdog site in your Netlify account.
5. Remove any keys you saved, in your Claude environment's settings.

## Children

Steward is not intended for people under 18.

## Changes

If this policy changes, the new version will be published here with a new date.

## Contact

Questions about privacy: email support@agent-steward.com, or open an issue at https://github.com/kingdombuildingbibleapp-crypto/Steward/issues
