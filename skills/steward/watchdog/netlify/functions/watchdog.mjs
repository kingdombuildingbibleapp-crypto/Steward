// Steward watchdog: runs hourly on Netlify, with no AI involved.
// Checks every watched site from outside. If a site meant to be public is behind
// Netlify's team-login wall and AUTO_FIX includes "restore_access", it turns the wall off,
// re-checks, and records what it did. Everything else is reported, never changed.
import { getStore } from "@netlify/blobs";

const API = "https://api.netlify.com/api/v1";
const env = k => (process.env[k] || "").trim();

async function api(path, opts = {}) {
  const r = await fetch(API + path, { ...opts, headers: { Authorization: `Bearer ${env("NETLIFY_TOKEN")}`, "Content-Type": "application/json", ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`Netlify API ${r.status} on ${path}`);
  return r.json();
}

async function probe(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "steward-watchdog/1" } });
    const body = r.status === 401 ? await r.text() : "";
    return { code: r.status, ms: Date.now() - t0, loginWall: r.status === 401 && body.includes("edge-access") };
  } catch (e) {
    return { code: 0, ms: Date.now() - t0, error: String(e.message || e).slice(0, 120) };
  }
}

async function notify(text) {
  const topic = env("NTFY_TOPIC");
  if (!topic) return;
  try { await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, { method: "POST", body: text, headers: { Title: "Steward watchdog" } }); } catch {}
}

export default async () => {
  const at = new Date().toISOString();
  const hasToken = !!env("NETLIFY_TOKEN");
  const autoFix = env("AUTO_FIX").split(",").map(s => s.trim()).filter(Boolean);
  const skip = new Set(env("SKIP_SITES").split(",").map(s => s.trim()).filter(Boolean));
  const self = env("WATCHDOG_SITE_ID") || env("SITE_ID");

  // Which sites to watch: every site on the account when there's a token, else WATCH_URLS.
  let sites = [];
  if (hasToken) {
    const list = await api("/sites?per_page=100");
    sites = list.filter(s => s.id !== self && !skip.has(s.name)).map(s => ({ id: s.id, name: s.name, url: s.ssl_url || s.url, sso: !!s.sso_login, password: !!s.has_password }));
  } else {
    sites = env("WATCH_URLS").split(",").map(s => s.trim()).filter(Boolean).map(u => ({ id: null, name: u.replace(/^https?:\/\//, "").replace(/\/$/, ""), url: u }));
  }

  const results = [], actions = [];
  for (const s of sites) {
    const p = await probe(s.url);
    let status = p.code >= 200 && p.code < 400 ? "ok" : p.code === 0 || p.code >= 500 ? "down" : "warn";
    let note = p.error ? `No response: ${p.error}` : p.loginWall ? "Visitors get a Netlify login page" : `HTTP ${p.code}`;

    if (p.loginWall && hasToken && autoFix.includes("restore_access") && s.id) {
      try {
        const before = await api(`/sites/${s.id}`);
        if (before.sso_login) {
          await api(`/sites/${s.id}`, { method: "PATCH", body: JSON.stringify({ sso_login: false }) });
          await new Promise(r => setTimeout(r, 4000));
          const after = await probe(s.url);
          const fixed = after.code >= 200 && after.code < 400;
          if (!fixed) await api(`/sites/${s.id}`, { method: "PATCH", body: JSON.stringify({ sso_login: true }) });
          actions.push({ at, site: s.name, what: "Turned off Netlify team login so visitors can reach the site", verified: fixed ? `Re-checked: HTTP ${after.code}` : `Still HTTP ${after.code}, so the change was undone`, undo: "Netlify > Site configuration > Visitor access: turn team login back on", kept: fixed });
          if (fixed) { status = "ok"; note = `Login wall removed by the watchdog; now HTTP ${after.code}`; }
        }
      } catch (e) { note += ` (fix failed: ${String(e.message || e).slice(0, 80)})`; }
    }
    results.push({ name: s.name, url: s.url, netlifyId: s.id || null, status, code: p.code, ms: p.ms, note });
  }

  const summary = {
    at, mode: hasToken ? (autoFix.length ? "fix" : "report") : "report-only (no token)",
    counts: { ok: results.filter(r => r.status === "ok").length, warn: results.filter(r => r.status === "warn").length, down: results.filter(r => r.status === "down").length },
    results, actions
  };

  const store = getStore("watchdog");

  // Call Steward (a Claude Managed Agents session) when a site newly goes wrong.
  // Needs ANTHROPIC_API_KEY, STEWARD_AGENT_ID and STEWARD_ENVIRONMENT_ID; STEWARD_VAULT_ID holds the
  // customer's Netlify token. One call per site per INCIDENT_COOLDOWN_HOURS (default 6), capped at $3 a run.
  const incidents = [];
  const stillBad = results.filter(r => r.status !== "ok");
  if (stillBad.length && env("ANTHROPIC_API_KEY") && env("STEWARD_AGENT_ID") && env("STEWARD_ENVIRONMENT_ID")) {
    const cooldownMs = (Number(env("INCIDENT_COOLDOWN_HOURS")) || 6) * 3600 * 1000;
    const lastCalled = (await store.get("incidents", { type: "json" })) || {};
    const due = stillBad.filter(r => !lastCalled[r.url] || Date.now() - Date.parse(lastCalled[r.url]) > cooldownMs);
    if (due.length) {
      let grants = {};
      try { grants = JSON.parse(env("STEWARD_GRANTS") || "{}"); } catch {}
      const kickoff = {
        customer: env("STEWARD_CUSTOMER") || "Steward customer",
        timezone: env("STEWARD_TIMEZONE") || "America/New_York",
        grants,
        sites: due.map(r => ({ name: r.name, url: r.url, ...(r.netlifyId ? { netlifyId: r.netlifyId } : {}) })),
        watchdog: due.map(r => ({ url: r.url, status: r.status, code: r.code, note: r.note }))
      };
      const H = { "content-type": "application/json", "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2026-10-21", "anthropic-beta": "managed-agents-2026-04-01" };
      try {
        const sr = await fetch("https://api.anthropic.com/v1/sessions", { method: "POST", headers: H, body: JSON.stringify({
          agent: env("STEWARD_AGENT_ID"), environment_id: env("STEWARD_ENVIRONMENT_ID"),
          ...(env("STEWARD_VAULT_ID") ? { vault_ids: [env("STEWARD_VAULT_ID")] } : {}),
          title: `Incident: ${due.map(r => r.name).join(", ")}`.slice(0, 200),
          budget: { type: "limit", max_list_cost: { currency: "USD", amount: env("STEWARD_RUN_BUDGET_CENTS") || "300" } }
        }) });
        const session = await sr.json();
        if (!sr.ok || !session.id) throw new Error(`session create ${sr.status}: ${JSON.stringify(session).slice(0, 160)}`);
        const er = await fetch(`https://api.anthropic.com/v1/sessions/${session.id}/events`, { method: "POST", headers: H, body: JSON.stringify({
          events: [{ type: "user.message", content: [{ type: "text", text: "The watchdog found a problem. Check these sites now and act within the grants.\n" + JSON.stringify(kickoff) }] }]
        }) });
        if (!er.ok) throw new Error(`send message ${er.status}`);
        due.forEach(r => { lastCalled[r.url] = at; });
        await store.setJSON("incidents", lastCalled);
        incidents.push({ at, session: session.id, sites: due.map(r => r.name) });
      } catch (e) {
        incidents.push({ at, error: String(e.message || e).slice(0, 200), sites: due.map(r => r.name) });
      }
    }
  }
  summary.incidents = incidents;

  const history = (await store.get("history", { type: "json" })) || [];
  history.unshift({ at, counts: summary.counts, actions: actions.length });
  await store.setJSON("latest", summary);
  await store.setJSON("history", history.slice(0, 72));
  if (actions.length) {
    const log = (await store.get("actions", { type: "json" })) || [];
    await store.setJSON("actions", [...actions, ...log].slice(0, 100));
  }

  const bad = results.filter(r => r.status !== "ok");
  if (actions.length || bad.length) {
    await notify([
      ...actions.map(a => `${a.kept ? "Fixed" : "Tried to fix"} ${a.site}: ${a.verified}`),
      ...incidents.map(i => i.session ? `Called Steward for ${i.sites.join(", ")}` : `Couldn't call Steward for ${i.sites.join(", ")}: ${i.error}`),
      ...bad.map(r => `${r.status.toUpperCase()} ${r.name}: ${r.note}`)
    ].join("\n"));
  }
  return new Response(JSON.stringify(summary.counts), { headers: { "content-type": "application/json" } });
};

export const config = { schedule: "@hourly" };
