// Receives a Netlify access token from the Connect flow and stores it in the customer's
// own Claude Managed Agents vault as the NETLIFY_TOKEN credential. The customer never sees a key.
// Needs ANTHROPIC_API_KEY set on this site. Optional: STEWARD_AGENT_ID / STEWARD_ENVIRONMENT_ID to
// return everything the backend needs to start the customer's schedule.
const API = "https://api.anthropic.com";
const env = k => (process.env[k] || "").trim();

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const key = env("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "not_configured", detail: "Set ANTHROPIC_API_KEY on this site to store tokens." }, 200);

  let body;
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const token = (body.access_token || "").trim();
  const customer = (body.customer || "customer").toString().slice(0, 80);
  if (!token) return json({ error: "no_token" }, 400);

  const H = { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-beta": "managed-agents-2026-04-01" };
  const call = async (method, path, payload) => {
    const r = await fetch(API + path, { method, headers: H, body: payload ? JSON.stringify(payload) : undefined });
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
    if (!r.ok) throw new Error(`${path} ${r.status}: ${text.slice(0, 200)}`);
    return data;
  };

  try {
    // One vault per customer. (In production, reuse an existing vault id you've recorded for this customer.)
    const vault = await call("POST", "/v1/vaults", { display_name: `netlify-${customer}` });
    await call("POST", `/v1/vaults/${vault.id}/credentials`, {
      display_name: "Netlify token",
      auth: {
        type: "environment_variable",
        secret_name: "NETLIFY_TOKEN",
        secret_value: token,
        networking: { type: "limited", allowed_hosts: ["api.netlify.com"] },
        injection_location: { header: true, body: false }
      }
    });
    return json({ stored: true, vault_id: vault.id, agent_id: env("STEWARD_AGENT_ID") || null, environment_id: env("STEWARD_ENVIRONMENT_ID") || null });
  } catch (e) {
    return json({ error: "store_failed", detail: String(e.message || e).slice(0, 200) }, 502);
  }
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
