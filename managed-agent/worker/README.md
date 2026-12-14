# Steward checkups: the worker agent and the Checkup button

Tap **Run checkup** in the Steward app (Personalize screen, owner only) and a Claude agent works through Steward's job queue with the owner's real code, then posts each finished answer back into Steward.

## How it fits together

1. **The button** (steward-ios, `CheckupStore.swift` + `SettingsView.swift`) sends the owner's Steward login token to the checkup endpoint.
2. **The endpoint** (`checkup/`, its own Netlify site, separate from steward-connect) asks steward-connect who the token belongs to. Only the owner (`OWNER_EMAIL`) gets through. It then starts one Claude Managed Agents session and tells it to run a checkup. Tapping again within 10 minutes is refused.
3. **The worker agent** (`agent.md`) gets Claude's full built-in toolset: bash, read, write, edit, glob, grep, web search and web fetch. It also gets all 7 of the owner's repositories mounted under `/workspace`, and two secrets it can use but never see:
   - `STEWARD_RUNNER_KEY`, sent only to steward-connect.netlify.app
   - `NETLIFY_TOKEN`, sent only to api.netlify.com

   It lists, claims, does and completes the jobs, at most 4 per checkup.

Nothing in steward-connect's login or queue code changes.

## One-time setup (owner)

You need a **Claude Console** account (platform.claude.com, separate from claude.ai) and the `ant` CLI. Sign in with `ant auth login`, or set `ANTHROPIC_API_KEY`.

1. **Create the agent, environment and vault:**
   ```bash
   ant apply managed-agent/worker/agent.md managed-agent/worker/environment.yaml managed-agent/worker/vault.yaml
   ```
   Note the `agent_…`, `env_…` and `vlt_…` ids it prints.

2. **Add the two secrets to the vault.** In the Console, open Vaults → steward-worker → Add credential → Environment variable, or use the API.
   - `STEWARD_RUNNER_KEY`
     - Value: the runner key, the same as the `STEWARD_RUNNER_KEY` on the steward-connect Netlify site
     - Allowed hosts: `steward-connect.netlify.app`
     - Injection: **body** (the queue reads it from the JSON body). The Console defaults to header-only, so tick body.
   - `NETLIFY_TOKEN`
     - Value: a Netlify personal access token
     - Allowed hosts: `api.netlify.com`
     - Injection: header

3. **Make a GitHub token** (github.com → Settings → Developer settings → Fine-grained tokens):
   - Repositories: the 7 listed in `checkup/netlify/functions/start-checkup.mjs`
   - Permission: Contents **Read**. Choose **Read and write** only if you want jobs to be able to push `steward/…` branches when a job asks.

4. **Deploy `checkup/` as a new Netlify site named `steward-checkup`** (base directory `checkup`). Then set these environment variables on that site:

   | Variable | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | a Claude Console API key |
   | `STEWARD_WORKER_AGENT_ID` | `agent_…` from step 1 |
   | `STEWARD_WORKER_ENVIRONMENT_ID` | `env_…` from step 1 |
   | `STEWARD_WORKER_VAULT_ID` | `vlt_…` from step 1 |
   | `GITHUB_TOKEN` | the token from step 3 |
   | `OWNER_EMAIL` | the email you sign in to Steward with |
   | `CHECKUP_BUDGET_CENTS` | optional, default `500` ($5 cap per checkup) |
   | `CHECKUP_COOLDOWN_MINUTES` | optional, default `10` |

5. **Build the app** with the button: the `check/checkup-button` branch of steward-ios, through the usual Codemagic → TestFlight build.

## Cost

Checkups bill to the Claude Console account, not the claude.ai plan: model tokens plus Managed Agents session time (in beta; Steward's other README notes $0.08 per hour of run time). Each checkup has a hard cap, `CHECKUP_BUDGET_CENTS`, default $5. An empty queue ends in a few seconds.

## Safety

- Only the owner's login can start a checkup, and secrets live in the vault and on Netlify, never in the app or in the agent's sandbox.
- Each tool call is checked by Claude's `auto` permission policy. A call it can't decide on pauses and waits; nobody answers it in an unattended run, so open the session in the Console to allow or deny it.
- The agent's rules: no pushing or deploying unless a job asks (and then only to a new `steward/…` branch), no deleting, no purchases, no contacting people, never revealing a secret.

To watch or review a checkup, open Console → Agents → Sessions; each one is titled "Steward checkup <time>".
