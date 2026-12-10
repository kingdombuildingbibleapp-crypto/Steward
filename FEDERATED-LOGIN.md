# Hands-off login for Steward's own automation (no stored key)

This removes the pasted Claude key from your own setup work. With Workload Identity Federation (WIF), a Steward session or a server authenticates to Anthropic by presenting a short-lived identity token it already has, and Anthropic exchanges it for an access token automatically. No long-lived `sk-ant-...` key sits in an environment variable or a file.

## What it replaces

- Today: a session that creates agents/deployments needs `ANTHROPIC_API_KEY` set somewhere.
- With WIF: the session sets three env vars that point at a federation rule; the SDK/CLI does the token exchange and refresh. There is no secret to leak.

## One-time setup (the only human step)

A federation rule must be created once, by a human, in the Claude Console. It can't be created by API — that's deliberate, and it's the single click this design still needs.

1. **Create a service account** with the `admin` role (or `developer`, if it only manages agents, not org settings): Console → Settings → Service accounts → Create.
2. **Create a federation issuer** for wherever your identity tokens come from (your CI provider, your cloud's OIDC, or your own token service): Console → Settings → Federation → Issuers → Create. You give it the issuer URL and audience.
3. **Create a federation rule** targeting that service account, with `oauth_scope: org:admin` (or a narrower scope): Console → Settings → Federation → Rules → Create. Copy the rule ID (`fdrl_...`).

## Then, in any session or server

Set these and construct the client/CLI with no key:

```bash
export ANTHROPIC_FEDERATION_RULE_ID=fdrl_...          # from step 3
export ANTHROPIC_ORGANIZATION_ID=<your org uuid>
export ANTHROPIC_SERVICE_ACCOUNT_ID=svac_...          # the rule's target (optional)
export ANTHROPIC_IDENTITY_TOKEN_FILE=/path/to/jwt      # or ANTHROPIC_IDENTITY_TOKEN=<jwt>
```

The SDK and `ant` detect these, exchange the identity token for a short-lived access token, and refresh before it expires. A bare `Anthropic()` / `ant ...` then works with nothing secret stored.

## Where this fits Steward

- **Your own management work** (creating agents, schedules): run it in a session configured with WIF instead of a pasted key.
- **The standalone product's backend**: the server that creates each customer's vault and schedule authenticates by WIF, so it holds no Anthropic key at all — only the per-customer Netlify tokens the Connect button captures, which live in each customer's vault, not on your server.

## Honest limits

- The identity token still has to come from somewhere your runtime trusts (a cloud's OIDC, your CI, your own issuer). WIF moves the trust to that issuer; it doesn't make trust disappear.
- The federation rule is the one thing only a human in the Console can create. Everything after it is automatic.
- Managed Agents and WIF are both in beta; confirm availability for your account before relying on it in production.
