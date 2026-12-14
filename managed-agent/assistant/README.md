# Steward, all-in-one

Every chat message in the Steward app (and every "Hey Siri, ask Steward") goes to a Claude Managed Agents session running the **Steward** agent (`agent.md`). Each conversation gets:

- Claude Opus 5.5 with web search and web fetch
- its own private Linux computer (run code, analyze data, build things)
- skills for PDF, Word, Excel and PowerPoint files, plus **skill-creator** (`../skills/skill-creator`, Apache-2.0, from github.com/anthropics/skills) so Steward can write new skills
- a memory folder per person, kept across all their chats

The owner's chats also get monday.com, Hugging Face and Speko (connected apps), Tavily research, the Netlify API and the owner's GitHub repos.

## How the pieces fit

| Piece | Where | What it does |
|---|---|---|
| Steward agent | `managed-agent/assistant/agent.md` | Who Steward is, his tools and rules |
| Chat computer | `managed-agent/assistant/environment.yaml` | One sandbox per conversation |
| Owner's vault | `managed-agent/assistant/owner-vault.yaml` | Logins for the owner's services |
| Chat endpoint | `agent/` (Netlify site **steward-agent**) | Signs the person in through steward-connect's `me`, runs the session, enforces the caps, relays permission prompts |
| App | steward-ios, `StewardAPI.agentEndpoint` | Chat and Siri questions go to the new endpoint; voice stays on steward-ask |

steward-connect's login and queue code are not changed. The new endpoint only calls its `me` action.

## Rules built in

- **Outside services need permission.** Steward is told to ask before using any outside service, paid API or sign-up, saying what it costs and who pays. He never pays or signs up himself. On top of that, every action in a connected app is set to *always ask*: the chat shows what he wants to do, and the person replies **allow** or **deny**.
- **Spending caps.** Each person has a monthly allowance by plan (`PLAN_CAPS_CENTS`, default `{"owner":5000,"default":300}`: $50 for the owner, $3 for everyone else). Every session's hard budget is kept at "spent so far + what's left this month", so Claude's servers stop the work at the cap, and no new message is accepted once the month is used up. Add your plan names to the JSON, e.g. `{"owner":5000,"default":300,"pro":1500}`.

## One-time setup (owner)

1. **Create the agent.** With Anthropic's CLI (`ant`, version 2.18.0 or later) signed in to your Claude Console account (`ant auth login`):

   ```
   ant apply managed-agent/assistant/agent.md managed-agent/assistant/environment.yaml managed-agent/assistant/owner-vault.yaml
   ```

   This also uploads skill-creator. Note the `agent_…`, `env_…` and `vlt_…` IDs it prints (also in `claude-lock.json`).

2. **Add your logins to the owner vault** (Console → Managed Agents → Vaults → steward-owner). Steward can use these but never see them.
   - **Hugging Face:** MCP credential, static bearer, server URL `https://huggingface.co/mcp`, token from huggingface.co/settings/tokens.
   - **monday.com:** MCP credential for `https://mcp.monday.com/mcp`. It signs in with OAuth; if the Console offers a "connect" button, use it, otherwise add the access and refresh tokens from monday.com's OAuth app.
   - **Speko:** MCP credential for `https://mcp.speko.ai/mcp` (OAuth, same as monday.com).
   - **Tavily:** environment-variable credential `TAVILY_API_KEY`, allowed host `api.tavily.com`, header only.
   - **Netlify:** environment-variable credential `NETLIFY_TOKEN`, allowed host `api.netlify.com`, header only.

   A missing login doesn't break anything: that service just won't work until it's added.

3. **Deploy the endpoint.** Create a new Netlify site named **steward-agent** from this repo with base directory `agent/`, and set:
   - `ANTHROPIC_API_KEY`: a Claude Console API key
   - `STEWARD_AGENT_ID`, `STEWARD_ENVIRONMENT_ID`: from step 1
   - `OWNER_EMAIL`: your Steward sign-in email
   - `STEWARD_OWNER_VAULT_ID`: from step 1
   - `GITHUB_TOKEN` (optional): fine-grained token for your repos, to mount them in your chats
   - `PLAN_CAPS_CENTS` (optional): see above

4. **Build the app** from the steward-ios branch `check/all-in-one` on Codemagic as usual.

## Costs

Billed to the Claude Console account: model tokens plus session run time (about $0.08 an hour while Steward is working). Outside services (Tavily, Speko, Hugging Face paid features, monday.com plans) bill to the account that owns them. The monthly caps above cover the Claude side only.

## Not done yet

- **Downloading files:** Steward saves files to `/mnt/session/outputs/`, but the app can't download them yet. He puts the key content in his reply instead.
- **Connected apps for customers:** each customer would need to sign in to their own monday.com and so on. That needs a sign-in page per service; today only the owner's chats get connected apps.
- **Pictures, video and music:** Claude can't make these itself; that needs an outside service (with the owner's permission, as above).
- **Scheduled tasks** ("every morning, check…"): Managed Agents supports scheduled runs; not wired to the app yet.
