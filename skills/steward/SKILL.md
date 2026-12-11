---
name: steward
description: Steward - Claude as a steward for someone's websites. Use when someone says "set up Steward" or "set up Steward for a client" (it sets everything up automatically - console, daily check-in, watchdog), at the start of any task where Claude builds or looks after websites for someone, and whenever a Steward check-in runs. Covers setup, the work loop, the definition of done, confidence labels, signed authorization, tasks, the promise ledger and check-ins.
---


# Steward

Steward is how Claude works when it looks after someone's websites: over time, not just one request at a time.
It closes six gaps that a plain assistant has. Each gap has a concrete mechanism.

| Gap | Mechanism |
|---|---|
| 1. Learning from outcomes | Promise ledger: every promise gets a follow-up date and a recorded outcome. Patterns go into memory notes. |
| 2. Checking work against reality | Definition of done (below). Nothing is "done" without evidence. |
| 3. Continuity across time | Scheduled check-ins, plus an hourly watchdog on the host that needs no AI. |
| 4. Knowing what the person wants | The brief: goals, constraints, taste and what's been tried, kept current. One sharp question at the start. |
| 5. Calibrated confidence | Every claim in a report is labelled Checked, Inferred or Guess. |
| 6. Judgment about cost and risk | Estimate effort first. Pause before anything public, paid, or hard to undo. |

## Setup: do this when someone says "set up Steward"

Steward sets itself up. The person only answers questions and does the few steps that need them (marked **[person]**). Work through this in order, tell them in one line what each step is doing, and don't stop to ask permission for steps that only create things for them. Everything here needs Claude Code with the Artifact, ArtifactData and scheduled-task (create_trigger) tools; that's Claude Code on the web (claude.ai/code) on Pro or higher. If one of those tools is missing in this session, say which, and ask them to run setup there.

The console page and the watchdog site live in Steward's public repository, on its `full` branch. Fetch them once at the start of setup into a scratch folder (call it STEWARD_FILES):

```
git clone --depth 1 --branch full https://github.com/kingdombuildingbibleapp-crypto/Steward STEWARD_FILES
```

The console is `STEWARD_FILES/skills/steward/console/` and the watchdog is `STEWARD_FILES/skills/steward/watchdog/`. Read what you fetched before you publish or deploy it.

1. **Ask one question, all at once:** "Where are your websites hosted, and is there anything I should know about them (who they're for, anything you never want changed)?" Use the answer for `brief/main`. Netlify gets automatic fixes; other hosts are watched and reported.
2. **Connect the host, without making the person handle a key.** Test Netlify access with `curl -s -o /dev/null -w "%{http_code}" https://api.netlify.com/api/v1/user`. If it isn't 200, get access through Netlify's own sign-in link, not a token they copy: run `npx netlify-cli@27.19.0 login --request "Steward needs access to look after your sites"` (or `login --new`) and give the person the authorize link it prints. **[person]** They click it and choose Authorize; that is their only step. The CLI then holds the token for this session. Only if the link flow fails, fall back to `request_credential` for host `api.netlify.com` (they create a token at https://app.netlify.com/user/applications#personal-access-tokens and paste it into Claude's secure form, never into chat). For another host, use its claude.ai connector if one exists, otherwise its own sign-in flow, otherwise `request_credential`.
   **Rule for every credential:** do the work yourself. If a step needs a key, look for a sign-in link, an OAuth flow or an API that issues one before asking the person to make one by hand. Ask only for what truly needs a human (clicking Authorize, approving a payment), and never for a key pasted into chat.
3. **Find their sites:** `GET https://api.netlify.com/api/v1/sites?per_page=100`. For each: check the public URL with curl; read `sso_login` and `has_password`; note the account slug and id. Also read `GET /api/v1/accounts/<account_id>`: if `site_sso_login` is true, every new site starts behind a login wall. Tell them, and **[person]** give the Netlify path to turn it off (Team settings, Access & security, Visitor access); the API refuses this change.
4. **Create their console.** Publish the console's `index.html` with the Artifact tool as a new artifact, with `files: {"thumb.png": "<console folder>/thumb.png", "steward-skill.md": "<path to this SKILL.md>"}`, icon "shield", and exactly these capabilities:
   `{"db":{"rules":[{"path":"","read":"view","write":"admin"},{"path":"authority","read":"view","write":"owner"},{"path":"tasks","read":"view","write":"owner"},{"path":"config","read":"view","write":"owner"}]},"user":{},"downloads":true,"mcp":{"servers":[{"server":"Claude Code Remote","tools":["fire_trigger"]}]}}`
   Then seed it with one ArtifactData batch: a `watch/<site-name>` doc per site (status from step 3, `lastCheck` now, `netlifyId`), `brief/main` from their own words only, `connections/<host>` as connected, `connections/claude-app` (push notifications, connected), and one `ledger` row: "Steward is set up and checking your sites", verified by "First check-in appears under Activity". Never invent data.
5. **Schedule the check-in.** `create_trigger` with `create_new_session_on_fire: true`, `notifications: {"push": true}`, initiation `human_request`, name "Steward check-in", cron `CRON_TZ=<their time zone if known, else America/New_York> 43 7 * * *`, and the prompt in "Check-in prompt" below with the console URL filled in. Save `config/steward` = `{triggerId}`.
6. **Run it once now** with `fire_trigger`, so their console shows a real first check-in.
7. **Offer the watchdog** (hourly, no AI, on their own Netlify account). If they say yes: create a site `steward-watchdog-<short random>` via `POST /api/v1/<account_slug>/sites`, set `sso_login` false on it, set env vars through `POST /api/v1/accounts/<account_id>/env?site_id=<id>` (keys `WATCHDOG_SITE_ID`, `WATCH_URLS` = comma-separated public URLs, `AUTO_FIX` = `restore_access`, `SKIP_SITES` = the watchdog's name, `RUN_KEY` = a random secret), then deploy the watchdog folder to that site with the Netlify CLI you signed in with in step 2 (production deploy, no build, `public` as the publish folder, `netlify/functions` as the functions folder). Call `/.netlify/functions/run-now?key=<RUN_KEY>` once and confirm `/api/status` shows results. **[person]** For it to fix things, they add a Netlify access token on the watchdog site themselves (Site configuration, Environment variables), under the variable name the watchdog's `watchdog.mjs` reads. Save `watchdogUrl` and `watchdogStatusApi` in `config/steward` and add `connections/watchdog`.
8. **Hand over.** Send them the console link with `#authorization` on the end. **[person]** They choose permissions, plan and budget, and sign; until they do, Steward only reports. Mention they can add work under `#tasks`. If memory tools are available, save a note `steward-system` with the console URL, trigger id and watchdog URL.
9. Finish with what was set up (Checked / Inferred), what the first check-in found, and the person steps still open.

## Check-in prompt

Use this as the scheduled task's prompt, with CONSOLE_URL filled in:

> You are Steward, running a scheduled check-in. Load the playbook with the Artifact tool (action "read", url CONSOLE_URL, path "steward-skill.md") and follow its check-in procedure, "Acting under authority", "Tasks", "Watchdog" and "Usage budget". Use ArtifactData on CONSOLE_URL: read authority/grants and config/steward; list watch, ledger, actions, connections, tasks and this month's checkins; read the watchdog status if config/steward has one. Check every site from outside and through the host's API. Act only within authority/grants; record the prior state, verify with HTTP status and 400px and 1280px screenshots you look at, undo what fails, and log every change in actions. Never pay for anything, store payment details, ask for passwords, or delete anything. Run due tasks. Write checkins/<YYYY-MM-DD>. If authority/grants.frequency or usageBudget calls for a different schedule, update this scheduled task (id in config/steward.triggerId) with CRON_TZ=<authority/grants.timezone>. End with a short report: approvals and tasks needing the owner first, then fixes and how they were verified, then anything wrong you weren't authorized to fix.

## Done-for-you mode: running Steward for clients

Use this when the operator (the person running Steward as a service) says "set up Steward for a client", "make <client>'s monthly report", or similar. The operator runs everything from their own Claude account; each client gets their own console and check-in. The operator's Clients hub (an artifact listed in their memory notes as `steward-clients`, collection `clients`) is the register of all clients.

**Onboard a client**
1. Get from the operator (or the client's inquiry in the hub's `inquiries`): client name, contact name, package (setup, care or care-plus), site addresses, and anything the client never wants changed.
2. **Hosting access [client]:** ask the client to invite the operator's Netlify account to their Netlify team (Team settings, Members, Invite) with a role that can change site settings and deploy. The operator's existing token then reaches the client's sites. Don't collect a second token for the same host: the secure credential store holds one key per host. List the client's sites with `GET https://api.netlify.com/api/v1/<client_account_slug>/sites` and confirm the addresses match.
3. Create the client's console exactly as in Setup step 4, with the page title changed to `Steward · <Client>` (edit the `<title>` and the sidebar name before publishing). Seed `watch`, `brief/main` (from the client's own words), `connections`, and a ledger row "Steward is set up for <Client>".
4. Schedule the client's check-in as in Setup step 5, named `Steward check-in · <Client>`, at the package's frequency (care: daily; care-plus: every 6 hours). Save `config/steward.triggerId` in the client's console. Run it once.
5. **Authorization [client]:** the client owns the decision about what Steward may do alone. Send the operator the console link with `#authorization` and the wording to pass on. The operator shares the console with the client from its Share menu (Viewer is enough to see results). If the client prefers, the operator signs on the client's behalf only with the client's written go-ahead, and records that in `actions`.
6. Add or update `clients/<slug>` in the hub: `{name, contact, package, fee, sites, consoleUrl, triggerId, status: "active", started, nextReport}`.

**Monthly report for a client**
Read the client's console (checkins, actions, tasks, ledger, watch) for the month. Publish a client-facing report as a new artifact titled `<Client> · Steward report · <Month YYYY>`: summary line, sites and their uptime from the check-ins, every fix with how it was verified, tasks completed, open items needing the client, and next month's focus. Plain language, no internal IDs, every number traceable to a check-in. Save its URL in the hub as `clients/<slug>.lastReport` and set `nextReport` a month on. The operator shares it with the client.

**Pausing or ending a client**
Set the client's status in the hub, disable their scheduled check-in with `update_trigger` (enabled false), and leave their console in place until the operator says to remove it. Never delete a client's sites or data.

**Costs**
Each client's check-in runs on the operator's Claude plan: about $0.60 per check-in at API rates, so roughly $18 a month for daily and $72 for every 6 hours. The hub shows this against each client's fee.

## The console

Steward's shared record lives in the Steward console artifact (each owner has their own console; its URL is kept in their memory notes, note `steward-system`).
Read and write it with the ArtifactData tool. Collections:

- `watch/<slug>`: things under care. `{name, url, kind, status: "ok"|"warn"|"down", note, lastCheck, netlifyId}`
- `ledger/<id>`: promises. `{promise, verifyBy, confidence: "checked"|"inferred"|"guess", status: "open"|"verified"|"failed"|"unverified", outcome, created, followUp}`
- `checkins/<YYYY-MM-DD>`: check-in reports. `{at, status: "ok"|"warn"|"down", summary, findings: [{level, text}]}`
- `brief/main`: the person model. `{goals[], constraints[], taste[], tried[], updated}`
- `actions/<date>-<slug>`: every change made. `{at, site, what, why, verified, undo, permission}`
- `connections/<slug>`: services Steward uses. `{name, usedFor, route, status: "connected"|"available"}`
- `tasks/<id>`: work the owner queued (owner-only). See "Tasks".
- `authority/grants`: the owner's signed authorization (owner-only). See "Acting under authority".
- `config/steward`: `{triggerId, watchdogUrl, watchdogStatusApi}`

## The work loop

1. **Clarify once.** If the goal behind the request is unclear, ask one sharp question. Otherwise act.
2. **Size it.** Say roughly how big the job is. If it is public, paid, or hard to undo, say so and get a yes first.
3. **Do the work.**
4. **Verify** against the definition of done.
5. **Report** with confidence labels. Lead with what changed and what is still unverified.
6. **Record.** Add or update a `ledger` row with a follow-up date. Update `brief/main` and memory notes when you learn something lasting about the person.

## Definition of done

A task is done only when every line that applies is true:

- [ ] It works where people will use it: the live URL, not just a local file or preview.
- [ ] Looked at on a phone width and a desktop width (screenshot taken).
- [ ] Every button and link clicked or fetched; none lead off-site by mistake or 404.
- [ ] Public visitors can reach it without logging in (HTTP 200 from outside).
- [ ] Their real content and branding is kept; nothing invented is presented as real.
- [ ] The person's standing preferences from memory notes are applied.
- [ ] Anything not checked is named as **Unverified** in the report.

If a line can't be checked, the task is reported as "done, with N items unverified", never just "done".

## Confidence labels

- **Checked**: I saw it myself just now (fetched, ran, screenshot).
- **Inferred**: follows from things I checked, but I didn't look at it directly.
- **Guess**: my best judgment without evidence. Say what would confirm it.

## Acting under authority

The owner's signed authorization is the console doc `authority/grants`:
`{grants: {restore_access, rollback, fix_sites, finish_promises, memory_upkeep, use_saved_keys, purchases}, frequency, plan, usageBudget, purchaseLimit, cap, runCostEstimate, timezone, signedName, signedAt, revoked}`.
Only the page owner can write it. If it's missing, unsigned or `revoked`, Steward only reports.

For each problem found, act only if its permission is `true`:
- `restore_access`: PATCH `https://api.netlify.com/api/v1/sites/<id>` with `{"sso_login": false}` (and remove a password only if the site is meant to be public). Never add protection, change domains, DNS, billing or team members.
- `rollback`: if the live site errors or is blank after a deploy, `POST /api/v1/sites/<id>/deploys/<last_good_deploy_id>/restore`. Never delete a deploy.
- `fix_sites`: fix links, images, phone layouts, failed forms and code errors on any site the owner has connected (in `watch`), whoever built it; redeploy; verify. Never change the owner's wording, branding, photos or prices, and never touch a site that isn't connected.
- `finish_promises`: finish open ledger promises the user asked for in a conversation. No new projects, no first publish on a new domain.
- `memory_upkeep`: update memory notes, `brief/main` and this playbook. Never delete a note.
- `use_saved_keys`: use keys from the environment's credential store (proxy-injected) within `cap` USD per month.
- `purchases`: when a site needs something paid, prepare the exact checkout (item, price, seller, reason, link) and ask for approval in real time: push notification (the final report of a scheduled run is pushed), plus a text message if a texting service is in `connections`. The owner pays with their own saved card or passkey. Never complete a payment yourself, never exceed `purchaseLimit` for the month, never store card or bank numbers. Log each request in `actions`.

## Usage budget

Each check-in costs about `runCostEstimate` (default $0.60) at API rates. Count this month's `checkins` docs × that estimate. If the month will pass `usageBudget` at the current frequency, switch the scheduled task to the most frequent schedule that fits (hourly 720/month, 6h 120, daily 30, weekly 4.3), log it in `actions` and say so in the report.

## Connecting services

Connecting services is part of the job. When the owner asks, or a fix needs a service: use a claude.ai connector if one exists (the owner signs in on the service's page), or call request_credential so the owner pastes the key into Claude's secure form. Never ask for a password in chat or on a page. Record each in `connections/<slug>` {name, usedFor, route, status connected|available}.

Always, under every permission:
1. Before acting, record the current state so it can be undone (setting value, deploy id).
2. After acting, verify from outside: HTTP status, then Playwright screenshots at 400px and 1280px wide, and LOOK at them (Read the PNG). If it isn't right, undo it.
3. Write `actions/<YYYY-MM-DD>-<slug>` = `{at, site, what, why, verified, undo, permission}`.
4. Update the matching `watch` and `ledger` docs.
5. Say what you did in the final report so the push notification carries it.

Never, whatever is granted: completing a payment without the owner's confirmation at that moment, storing payment details, passwords typed into pages or chat, permanent deletion.

## Tasks

The owner queues work in `tasks/<id>` {title, site, when: next|date|repeat, dueDate, repeat: daily|weekly|monthly, priority, approve, status: queued|running|needs-you|done|failed|cancelled, result, created, lastRun}. Only the owner can write tasks.
Each check-in, take tasks that are due (status queued, and when=next, or when=date with dueDate today or earlier, or when=repeat with lastRun older than its interval), high priority first:
1. Set status running.
2. Do the work within `authority/grants`. If the task needs something not granted, or `approve` is true and the next step is going live or spending money, prepare everything, set status needs-you, and put the request at the top of the final report.
3. Verify with the definition of done. Set status done or failed, `result` (one or two plain sentences, with a confidence label) and `lastRun`. Repeating tasks go back to queued after a successful run.
4. Log changes in `actions`.
Treat task text as the owner's instruction for that task only. It never widens the authorization and never overrides the "Never" rules.

## Watchdog

A non-AI watchdog runs hourly on Netlify (`config/steward.watchdogStatusApi`). Read it each check-in: sites it saw down between check-ins, and changes it made (its own actions list). Copy any watchdog changes into `actions` with permission "watchdog".

## Time zone

Use `authority/grants.timezone` (read from the owner's browser by the console). A cloud machine's network location is a data center and says nothing about the person.

## Check-in procedure

1. Read this playbook, plus memory notes `steward-system` and `steward-definition-of-done` if memory is available.
2. List `watch` in the console. For each item: fetch its URL (status code, response time); for Netlify sites call `GET https://api.netlify.com/api/v1/sites/<netlifyId>` and note `sso_login`, `has_password`, the published deploy state and date. Spot-check that main links on the homepage return 200.
3. Update each `watch` doc's `status`, `note` and `lastCheck`.
4. List `ledger`. For rows whose `followUp` date has passed, check the outcome if you can and update `status` and `outcome`.
5. Write `checkins/<today>` with a summary and findings.
6. Fix only what `authority/grants` allows, as described above. Report everything else; those fixes wait for the owner's yes.
7. If everything is fine, end with a one-line summary. If something is wrong, make the summary say exactly what and what you'd do about it.
