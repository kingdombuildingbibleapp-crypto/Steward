<p align="center"><img src="assets/steward-icon-512.png" width="96" alt="Steward logo"></p>

# Steward

Claude as a steward for your websites. Steward checks your sites on a schedule, fixes what you authorize, proves every fix on the live site, and keeps its promises on the record.

**Built with Claude.** Steward runs on Claude by Anthropic. Also available as a personal assistant at [agent-steward.com](https://agent-steward.com) and on the [App Store](https://apps.apple.com/us/app/agent-steward/id6842698870).

Say **"Set up Steward"** and it sets itself up: it connects your host, finds your sites, builds your private console, schedules a daily check-in, runs the first one, and offers an hourly watchdog that runs on your own host without AI.

![Steward console](assets/screenshots/console-authorization.png)

## Install

Requires a Claude plan that includes Claude Code (Pro or higher).

**In claude.ai** (also works in Claude Code on the web): Customize, Plugins, Add, then add this marketplace (`kingdombuildingbibleapp-crypto/steward`) or upload the plugin zip from the Releases page.

**In Claude Code:**

```bash
claude plugin marketplace add kingdombuildingbibleapp-crypto/steward
```

```bash
claude plugin install steward@steward-plugins
```

Then open Claude Code on the web and say: **Set up Steward.**

## What you get

| | |
|---|---|
| **Console** | A private dashboard: sites, tasks, promises, activity, authorization and guide. Every view has its own link. |
| **Daily check-in** | A scheduled Claude session that checks every site, runs your queued tasks, and fixes what you've authorized. |
| **Watchdog** | An hourly checker deployed to your own Netlify account. No AI, so it keeps working between check-ins. |
| **Signed authorization** | You choose, permission by permission, what Steward may do alone. Everything starts switched off. |

## Safety

- Steward acts only within the permissions you sign, and you can revoke them at any time.
- Every change is logged with how it was verified and how to undo it. Changes that fail verification are undone.
- Steward never completes a payment on its own, never stores card or bank details, never asks for passwords in chat or on a page, and never deletes sites, domains, past versions or notes.
- Credentials go through claude.ai connectors or Claude's secure key form, so Steward can use them without seeing them.

Automatic fixes support Netlify today. Sites on other hosts are monitored and reported on.

## Layout

```
.claude-plugin/plugin.json        plugin manifest
.claude-plugin/marketplace.json   marketplace listing for this repo
.claude-plugin/icon.png           listing icon
skills/steward/SKILL.md           setup procedure and playbook
skills/steward/console/           the console page
skills/steward/watchdog/          the hourly watchdog site
```

## License

See [PRIVACY.md](PRIVACY.md) for what Steward handles and where it is kept.

MIT. Created by Arron Pinkney. Steward is built with Claude; it is not an official Anthropic product.
