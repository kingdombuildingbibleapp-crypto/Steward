# Steward Connect — OAuth "Connect Netlify" service

A customer clicks **Connect with Netlify**, signs in on Netlify's own page, and Steward gets access without the customer ever creating or copying a key.

- `public/connect.html` — the Connect button. Sends the user to `https://app.netlify.com/authorize` (implicit grant).
- `public/callback.html` — receives the token Netlify returns in the URL fragment, verifies `state`, and posts it to the function.
- `netlify/functions/store-netlify-token.mjs` — stores the token in the customer's own Claude Managed Agents vault as `NETLIFY_TOKEN` (limited to api.netlify.com, headers only). Needs `ANTHROPIC_API_KEY` on the site (or use WIF — see ../FEDERATED-LOGIN.md).

## One-time setup

1. Register a Netlify OAuth app at https://app.netlify.com/applications → New OAuth app. Set its Redirect URI to this site's `/callback.html`.
2. Paste the app's Client ID into `public/config.js`.
3. Set `ANTHROPIC_API_KEY` (or WIF env vars) on the site so the function can create vaults.

Netlify's OAuth token is account-wide (no scopes are documented), so treat it like any sensitive credential: it lives only in the vault, and the customer can revoke it anytime in their Netlify applications settings.
