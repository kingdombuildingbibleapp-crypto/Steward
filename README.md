# Steward

Your own personal assistant, built with Claude. You choose his name, personality and rules, and you sign exactly what he may do on his own. Everything else waits for your OK.

**Built with Claude.** Steward runs on Claude by Anthropic. Use him on the web at [agent-steward.com](https://agent-steward.com), on the [iPhone app](https://apps.apple.com/us/app/agent-steward/id6842698870), and now inside Claude.

## What this plugin adds

**The Steward connector.** Sign in with your Agent Steward account and Claude can talk to your own Steward:

| Tool | What it does |
|---|---|
| Ask Steward | Talk to him in his own name and personality. He handles your calendar and email (once connected), research, errands, bigger projects and your websites, within your permissions. |
| Customize Steward | Change his name, personality style, what he calls you, how he responds, what he knows about you, and his standing rules. |
| Permissions | See and change what he may do on his own, and his spending limit. |
| Tasks | Give him tasks now or at a set time, list them, remove them. |
| Websites and usage | Add sites for him to look after; see your plan's usage. |

**The Steward skill.** Say **"Set up Steward"** in Claude Code and he sets up website care himself: connects your host, finds your sites, builds your private console, schedules a daily check-in, runs the first one, and offers an hourly watchdog on your own host.

Need an account? Create one at [agent-steward.com](https://agent-steward.com). Need help? Email support@agent-steward.com.

## Install

The connector works anywhere Claude supports plugins. The website setup skill needs Claude Code on the web (Pro or higher).

**In claude.ai** (also works in Claude Code on the web): Customize, Plugins, Add, then add this marketplace (`kingdombuildingbibleapp-crypto/Steward`) or upload the plugin zip from the Releases page.

**In Claude Code:**

```bash
claude plugin marketplace add kingdombuildingbibleapp-crypto/Steward
```

```bash
claude plugin install agent-steward@agent-steward-plugins
```

Then open Claude Code on the web and say: **Set up Steward.**

## What you get

| | |
|---|---|
| **Console** | A private dashboard: sites, tasks, promises, activity, authorization and guide. Every view has its own link. |
| **Daily check-in** | A scheduled Claude session that checks every site, runs your queued tasks, and fixes what you've authorized. |
| **Watchdog** | An hourly checker deployed to your own Netlify account. No AI, so it keeps working between check-ins. |
| **Signed authorization** | You choose, permission by permission, what Steward may do alone. Everything starts switched off. |

## Data and services

| Service | Used by | What is sent |
|---|---|---|
| steward-connect.netlify.app (the Steward connector) | Connector | Your messages to Steward, your Steward settings, tasks, permissions and website addresses. Kept in your Agent Steward account until you delete it. |
| api.anthropic.com | Steward's servers | Your messages, to generate Steward's replies. |
| api.netlify.com | Skill | Your own Netlify sites' settings and deploys, using your own Netlify sign-in. |
| github.com (this repository's `full` branch) | Skill | Nothing sent; setup downloads the console page and watchdog from here. |

Steward does not sell your data or use it for advertising. Delete your account and its data any time at [agent-steward.com](https://agent-steward.com). Details: [PRIVACY.md](PRIVACY.md).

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
skills/steward/SKILL.md           setup procedure and playbook
```

The console page and the watchdog site are on the `full` branch; setup fetches them.

## License

See [PRIVACY.md](PRIVACY.md) for what Steward handles and where it is kept.

MIT. Created by Arron Pinkney. Steward is built with Claude; it is not an official Anthropic product.
