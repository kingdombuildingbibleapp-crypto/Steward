// Starts a Steward checkup: a Claude Managed Agents session running the Steward worker agent,
// with the owner's GitHub repositories mounted, told to work through Steward's job queue.
//
// This is its own Netlify site, separate from steward-connect: it never touches the login or queue code.
// It only *reads* steward-connect once per call, to confirm the caller is the signed-in owner.
//
// POST /.netlify/functions/start-checkup   body: {"token": "<Steward login token>"}
// -> {"ok": true, "session": "sesn_..."} or {"ok": false, "error": "..."}
//
// Environment variables (Netlify site settings, never in the app):
//   ANTHROPIC_API_KEY             Claude API key (Claude Console)
//   STEWARD_WORKER_AGENT_ID       agent_... from `ant apply managed-agent/worker/agent.md`
//   STEWARD_WORKER_ENVIRONMENT_ID env_...   from `ant apply managed-agent/worker/environment.yaml`
//   STEWARD_WORKER_VAULT_ID       vlt_...   the worker's vault (runner key + Netlify token)
//   GITHUB_TOKEN                  fine-grained GitHub token, Contents: Read (Read and write to let jobs push branches)
//   OWNER_EMAIL                   the owner's Steward sign-in email
//   CHECKUP_BUDGET_CENTS          optional spend cap per checkup in US cents (default 500 = $5)
//   CHECKUP_COOLDOWN_MINUTES      optional minimum gap between checkups (default 10)
import Anthropic from "@anthropic-ai/sdk";
import { getStore } from "@netlify/blobs";

const AUTH_URL = "https://steward-connect.netlify.app/.netlify/functions/auth";
const OWNER = "kingdombuildingbibleapp-crypto";
const REPOS = [
  { name: "options-day-trader", branch: "claude/pensive-feynman-66wblb" },
  { name: "kingdom-building-study-bible" },
  { name: "the-book-of-elyon" },
  { name: "healthme" },
  { name: "Steward", branch: "full" },
  { name: "steward-ios" },
  { name: "restored-thoughts" },
];

const env = (k) => (process.env[k] || "").trim();
const reply = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Asks steward-connect who owns this login token. Only the owner may start a checkup.
async function isOwner(token) {
  try {
    const r = await fetch(AUTH_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "me", token }),
      signal: AbortSignal.timeout(15000),
    });
    const d = await r.json();
    const email = String(d?.user?.email || "").toLowerCase();
    return d?.ok === true && email !== "" && email === env("OWNER_EMAIL").toLowerCase();
  } catch {
    return false;
  }
}

export default async (req) => {
  if (req.method !== "POST") return reply(405, { ok: false, error: "Use POST." });

  const missing = ["ANTHROPIC_API_KEY", "STEWARD_WORKER_AGENT_ID", "STEWARD_WORKER_ENVIRONMENT_ID",
    "STEWARD_WORKER_VAULT_ID", "GITHUB_TOKEN", "OWNER_EMAIL"].filter((k) => !env(k));
  if (missing.length) return reply(500, { ok: false, error: `Checkups aren't set up yet (missing ${missing.join(", ")}).` });

  let token = "";
  try { token = String((await req.json())?.token || ""); } catch {}
  if (!token || !(await isOwner(token))) return reply(403, { ok: false, error: "Only the owner can start a checkup." });

  // One checkup at a time: refuse a second tap within the cooldown.
  const store = getStore("checkup");
  const last = await store.get("last", { type: "json" });
  const cooldownMs = (Number(env("CHECKUP_COOLDOWN_MINUTES")) || 10) * 60 * 1000;
  if (last?.at && Date.now() - Date.parse(last.at) < cooldownMs) {
    return reply(429, { ok: false, error: "A checkup started a few minutes ago. Give it a little time to finish." });
  }

  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  try {
    const session = await client.beta.sessions.create({
      agent: env("STEWARD_WORKER_AGENT_ID"),
      environment_id: env("STEWARD_WORKER_ENVIRONMENT_ID"),
      vault_ids: [env("STEWARD_WORKER_VAULT_ID")],
      async_tools: { type: "enabled" },
      title: `Steward checkup ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
      budget: { type: "limit", max_list_cost: { currency: "USD", amount: env("CHECKUP_BUDGET_CENTS") || "500" } },
      resources: REPOS.map((r) => ({
        type: "github_repository",
        url: `https://github.com/${OWNER}/${r.name}`,
        mount_path: `/workspace/${r.name}`,
        authorization_token: env("GITHUB_TOKEN"),
        ...(r.branch ? { checkout: { type: "branch", name: r.branch } } : {}),
      })),
    });
    await client.beta.sessions.events.send(session.id, {
      events: [{ type: "user.message", content: [{ type: "text", text: "Run a checkup now: work through Steward's job queue." }] }],
    });
    await store.setJSON("last", { at: new Date().toISOString(), session: session.id });
    return reply(200, { ok: true, session: session.id });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    return reply(502, { ok: false, error: `Couldn't start the checkup${status ? ` (Claude API ${status})` : ""}.` });
  }
};
