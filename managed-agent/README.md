# Steward on Claude Managed Agents

The engine for a standalone Steward product. One shared agent (`agent.md`); per customer, an environment listing their site hosts, a vault holding their Netlify token as the `NETLIFY_TOKEN` environment-variable credential (limited to api.netlify.com, headers only), and a scheduled deployment whose first message carries their sites, signed permissions and time zone.

Each run writes `/mnt/session/outputs/report.json` and ends with a plain-language report. Managed Agents is in beta; it bills session run time ($0.08/hour) on top of model tokens.

Apply with Anthropic's CLI: `ant apply managed-agent/agent.md managed-agent/environment.yaml managed-agent/vault.yaml`, add the token to the vault, set `vault_ids`, then `ant apply managed-agent/deployment-daily.yaml`.

## Plans

- **Starter:** the watchdog (`skills/steward/watchdog`) checks every hour with no AI cost. When a site newly goes wrong it starts a Steward session itself (set `ANTHROPIC_API_KEY`, `STEWARD_AGENT_ID`, `STEWARD_ENVIRONMENT_ID`, `STEWARD_VAULT_ID`, `STEWARD_GRANTS`, `STEWARD_CUSTOMER` and `STEWARD_TIMEZONE` on the watchdog site; one call per site every 6 hours, $3 cap). Plus `deployment-weekly-starter.yaml`: one full review a week. Roughly $3 to $5 a month in Claude use.
- **Care and up:** `deployment-daily.yaml`, a daily check-in (about $15 to $21 a month in Claude use), plus the watchdog.
