// Steward's operations layer: one permission form per person, an audit trail that can't be quietly
// edited, proof and undo for every change, owned projects with milestones, promises, a brief, lessons
// learned from corrections, live sign-in hand-offs for computer use, and spending tokens under caps.
//
// Everything here is enforced on the server. Steward (and his helpers) reach it only through the
// steward_* tools; a tool call that the permission form doesn't allow is refused here, whatever the
// conversation says.
import { getStore } from "@netlify/blobs";
import { createHash, createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from "node:crypto";

export const env = (k) => (process.env[k] || "").trim();
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
export const userKey = (email) => sha(email).slice(0, 32);
const now = () => new Date().toISOString();
const rid = (n = 8) => randomBytes(n).toString("hex");
const store = () => getStore({ name: "steward-ops", consistency: "strong" });
const S = store;
const getJ = async (k, d = null) => (await S().get(k, { type: "json" }).catch(() => null)) ?? d;
const setJ = (k, v) => S().setJSON(k, v);
const listKeys = async (prefix) => {
  const out = [];
  try { const r = await S().list({ prefix }); for (const b of r.blobs || []) out.push(b.key); } catch {}
  return out.sort();
};
const secretKey = () => createHash("sha256").update("steward-ops:" + (env("STEWARD_INTERNAL_SECRET") || env("ANTHROPIC_API_KEY"))).digest();
export const sign = (s) => createHmac("sha256", secretKey()).update(String(s)).digest("base64url");
export const signOk = (s, sig) => {
  const a = Buffer.from(sign(s)); const b = Buffer.from(String(sig || ""));
  return a.length === b.length && timingSafeEqual(a, b);
};
// Saved third-party keys (a person's own Stripe key) are stored encrypted, never shown again.
const seal = (txt) => { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", secretKey(), iv); const enc = Buffer.concat([c.update(String(txt), "utf8"), c.final()]); return [iv, c.getAuthTag(), enc].map((x) => x.toString("base64url")).join("."); };
const unseal = (box) => { try { const [iv, tag, enc] = String(box).split(".").map((x) => Buffer.from(x, "base64url")); const d = createDecipheriv("aes-256-gcm", secretKey(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(enc), d.final()]).toString("utf8"); } catch { return ""; } };

// ---------- The permission form ----------
export const DEFAULT_GRANTS = {
  projects: true,            // take a project and own it until it's done
  team: true,                // lead a team: a Designer and a Checker under this same form
  make_changes: false,       // change live things (websites, accounts, settings) — each one recorded, proven, undoable
  browser_use: false,        // work in websites that have no API, in a browser on his own computer
  signin_services: [],       // sites he may ask them to sign in to (["*"] = any, still asked each time)
  spend: { on: false, per_purchase: 0, per_month: 0, auto_approve_under: 0, merchants: [], currency: "usd" }, // cents
  signedName: "", signedAt: "",
};
const OWNER_GRANTS = { ...DEFAULT_GRANTS, make_changes: true, browser_use: true, signin_services: ["*"] };

export async function grantsFor(u, isOwner = false) {
  const g = await getJ(`grants/${u}`);
  const base = isOwner ? OWNER_GRANTS : DEFAULT_GRANTS;
  if (!g) return { ...base, spend: { ...base.spend } };
  return { ...base, ...g, spend: { ...base.spend, ...(g.spend || {}) } };
}
export async function saveGrants(u, isOwner, input, signer) {
  const cur = await grantsFor(u, isOwner);
  const cents = (x) => Math.max(0, Math.round(Number(x) || 0));
  const g = {
    projects: !!input.projects, team: !!input.team, make_changes: !!input.make_changes, browser_use: !!input.browser_use,
    signin_services: (Array.isArray(input.signin_services) ? input.signin_services : String(input.signin_services || "").split(/[\s,]+/))
      .map((x) => String(x).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean).slice(0, 50),
    spend: {
      on: !!input.spend?.on,
      per_purchase: cents(input.spend?.per_purchase), per_month: cents(input.spend?.per_month),
      auto_approve_under: cents(input.spend?.auto_approve_under),
      merchants: (Array.isArray(input.spend?.merchants) ? input.spend.merchants : String(input.spend?.merchants || "").split(/[\s,]+/))
        .map((x) => String(x).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean).slice(0, 100),
      currency: "usd",
      stripe: cur.spend.stripe || "",          // sealed key, kept unless replaced
      cardholder: /^ich_[A-Za-z0-9]+$/.test(String(input.spend?.cardholder || "")) ? String(input.spend.cardholder) : (cur.spend.cardholder || ""),
    },
    signedName: String(signer || input.signedName || "").slice(0, 120), signedAt: now(),
  };
  if (input.spend?.stripe_key && /^(rk|sk)_(live|test)_/.test(String(input.spend.stripe_key).trim())) g.spend.stripe = seal(String(input.spend.stripe_key).trim());
  if (input.spend?.stripe_key === "remove") g.spend.stripe = "";
  if (g.spend.auto_approve_under > g.spend.per_purchase) g.spend.auto_approve_under = g.spend.per_purchase;
  await setJ(`grants/${u}`, g);
  await audit(u, "permissions.signed", { by: g.signedName, summary: grantsSummary(g) });
  return g;
}
export const publicGrants = (g) => ({ ...g, spend: { ...g.spend, stripe: g.spend.stripe ? "saved" : "" } });
const usd = (c) => `$${(Number(c || 0) / 100).toFixed(2)}`;
export function grantsSummary(g) {
  const s = g.spend;
  return [
    `Own projects until done: ${g.projects ? "yes" : "no"}`,
    `Lead a team (Designer + Checker): ${g.team ? "yes" : "no"}`,
    `Change live things (recorded, proven, undoable): ${g.make_changes ? "yes" : "no — ask first"}`,
    `Work in websites in his browser: ${g.browser_use ? "yes" : "no"}${g.browser_use ? `; sign-in allowed for: ${g.signin_services.length ? g.signin_services.join(", ") : "none yet"}` : ""}`,
    `Spending: ${s.on ? `on — up to ${usd(s.per_purchase)} a purchase, ${usd(s.per_month)} a month, approval needed above ${usd(s.auto_approve_under)}${s.merchants.length ? `, only at ${s.merchants.join(", ")}` : ""}` : "off"}`,
  ].join("\n");
}

// ---------- Audit trail: every entry carries the fingerprint of the one before ----------
export async function audit(u, kind, detail = {}) {
  const head = (await getJ(`audit-head/${u}`)) || { hash: "genesis", n: 0 };
  const entry = { n: head.n + 1, at: now(), kind, detail, prev: head.hash };
  entry.hash = sha(JSON.stringify({ n: entry.n, at: entry.at, kind, detail, prev: entry.prev }));
  await setJ(`audit/${u}/${String(entry.n).padStart(9, "0")}`, entry);
  await setJ(`audit-head/${u}`, { hash: entry.hash, n: entry.n });
  return entry;
}
export async function auditList(u, limit = 200) {
  const keys = (await listKeys(`audit/${u}/`)).slice(-limit);
  return (await Promise.all(keys.map((k) => getJ(k)))).filter(Boolean);
}
export async function verifyAudit(u) {
  const keys = await listKeys(`audit/${u}/`);
  let prev = "genesis", n = 0;
  for (const k of keys) {
    const e = await getJ(k);
    if (!e) return { ok: false, n, at: k, why: "missing entry" };
    const h = sha(JSON.stringify({ n: e.n, at: e.at, kind: e.kind, detail: e.detail, prev: e.prev }));
    if (e.prev !== prev || h !== e.hash) return { ok: false, n: e.n, why: e.prev !== prev ? "chain broken" : "entry altered" };
    prev = e.hash; n = e.n;
  }
  return { ok: true, n };
}

// ---------- Inbox: messages Steward sends to a chat when he's working in the background ----------
export async function notify(u, chat, text, extra = {}) {
  const box = (await getJ(`inbox/${u}`)) || [];
  box.push({ id: rid(6), chat: chat || "", text: String(text), at: now(), ...extra });
  await setJ(`inbox/${u}`, box.slice(-60));
}
export const inbox = async (u) => (await getJ(`inbox/${u}`)) || [];
export async function inboxAck(u, ids) {
  const set = new Set(ids || []);
  await setJ(`inbox/${u}`, ((await getJ(`inbox/${u}`)) || []).filter((m) => !set.has(m.id)));
}

// ---------- Brief, promises, lessons, watched sites ----------
export const briefFor = async (u) => (await getJ(`brief/${u}`)) || { goals: [], taste: [], constraints: [], tried: [], updated: "" };
export const lessonsFor = async (u) => (await getJ(`lessons/${u}`)) || [];
export async function addLesson(u, lesson, from = "correction") {
  const t = String(lesson || "").trim().slice(0, 300);
  if (!t || /^none\b/i.test(t)) return false;
  const all = await lessonsFor(u);
  if (all.some((l) => l.lesson.toLowerCase() === t.toLowerCase())) return false;
  all.push({ lesson: t, at: now(), from });
  await setJ(`lessons/${u}`, all.slice(-40));
  await audit(u, "learned", { lesson: t, from });
  return true;
}
export async function promisesFor(u) {
  const keys = await listKeys(`promise/${u}/`);
  return (await Promise.all(keys.map((k) => getJ(k)))).filter(Boolean);
}
export const watchFor = async (u) => (await getJ(`watch/${u}`)) || [];

export async function opsContext(u, isOwner) {
  const [g, brief, lessons, promises, projects] = await Promise.all([grantsFor(u, isOwner), briefFor(u), lessonsFor(u), promisesFor(u), projectsFor(u)]);
  const parts = [];
  const b = ["goals", "taste", "constraints", "tried"].filter((k) => brief[k]?.length).map((k) => `${k[0].toUpperCase() + k.slice(1)}: ${brief[k].join("; ")}`);
  if (b.length) parts.push("Their brief (keep it current with steward_brief):\n" + b.join("\n"));
  if (lessons.length) parts.push("Lessons from their corrections (always follow these):\n" + lessons.slice(-25).map((l) => `- ${l.lesson}`).join("\n"));
  const open = promises.filter((p) => p.status === "open");
  if (open.length) parts.push("Promises you made them, still open:\n" + open.slice(-15).map((p) => `- ${p.promise} (check by ${p.check_by})`).join("\n"));
  const act = projects.filter((p) => !["done", "stopped"].includes(p.status));
  if (act.length) parts.push("Projects you own for them:\n" + act.slice(-8).map((p) => `- ${p.title}: ${p.milestones.filter((m) => m.status === "done").length}/${p.milestones.length} milestones, ${p.status}`).join("\n"));
  const [watch, alerts] = await Promise.all([watchFor(u), getJ(`alerts/${u}`)]);
  if (watch.length) parts.push("Their sites (your uptime check, every ~10 minutes — this only tells you a page loads, NOT whether deploys succeed or limits are near):\n" + watch.slice(0, 20).map((w) => `- ${w.name}: ${w.status || "pending"}${w.code ? ` (${w.code})` : ""}${w.lastCheck ? `, checked ${w.lastCheck}` : ""}`).join("\n"));
  const recent = (alerts?.items || []).filter((a) => Date.now() - Date.parse(a.at) < 7 * 86400000);
  if (recent.length) parts.push("Alerts from their accounts (failed deploys, usage limits, billing, from their email — read in the last 7 days; ALWAYS mention open ones when asked how things are, and never say \"all fine\" while one is open):\n" + recent.slice(-15).map((a) => `- ${a.at.slice(0, 16)} [${a.service}] ${a.what}${a.status === "open" ? " (open)" : " (" + a.status + ")"}`).join("\n"));
  else if (alerts?.checked) parts.push(`Alert emails: none in the last 7 days (last read ${alerts.checked.slice(0, 16)}${alerts.inboxes?.length ? ` in ${alerts.inboxes.join(", ")}` : ""}).`);
  else parts.push("Alert emails: not being read yet (their Gmail isn't connected), so you can't see failed deploys or usage warnings. Say so plainly if asked about site health.");
  parts.push("Their permission form (enforced; the steward_* tools refuse anything outside it):\n" + grantsSummary(g));
  return parts.join("\n\n");
}

// ---------- Projects ----------
export async function projectsFor(u) {
  const keys = await listKeys(`project/${u}/`);
  return (await Promise.all(keys.map((k) => getJ(k)))).filter(Boolean).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
}
export const getProject = (u, id) => getJ(`project/${u}/${id}`);
export const saveProject = (u, p) => setJ(`project/${u}/${p.id}`, p);
export async function activeProjects() { return (await getJ("projects-active")) || []; }
export async function setActive(u, id, on) {
  const list = (await activeProjects()).filter((x) => !(x.u === u && x.id === id));
  if (on) list.push({ u, id });
  await setJ("projects-active", list);
}
export function rubricFor(p) {
  return `# Done means every milestone below is met, with proof\n\n` + p.milestones.map((m, i) =>
    `${i + 1}. **${m.title}** — done when: ${m.done_when}`).join("\n") +
    `\n\nFor every milestone there must be evidence the person can open: a live URL that answers 200, a file in /mnt/session/outputs/, or a screenshot that was looked at. Anything live was recorded with steward_record_change (before, after, proof, undo). Nothing is claimed that wasn't checked.`;
}

// ---------- Changes: proof and undo ----------
export async function changesFor(u) {
  const keys = (await listKeys(`change/${u}/`)).slice(-100);
  return (await Promise.all(keys.map((k) => getJ(k)))).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// ---------- Spending ----------
const monthKey = (u) => `spent/${u}/${new Date().toISOString().slice(0, 7)}`;
export const monthSpend = async (u) => (await getJ(monthKey(u))) || { cents: 0, items: [] };
const hostOf = (x) => String(x || "").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
function spendCheck(g, m, input) {
  const s = g.spend;
  const amount = Math.round(Number(input.amount_cents) || 0);
  if (!s.on) return "Spending is off on their permission form. Ask them to turn it on and set caps in Control → Permissions.";
  if (amount <= 0) return "Give the price in cents (amount_cents).";
  if (amount > s.per_purchase) return `That's over their per-purchase cap (${usd(s.per_purchase)}). Ask them to raise it or find a cheaper option.`;
  if (m.cents + amount > s.per_month) return `That would pass their monthly cap (${usd(s.per_month)}; ${usd(m.cents)} used). Ask them first.`;
  const host = hostOf(input.merchant_url || input.merchant);
  if (s.merchants.length && !s.merchants.some((x) => host === x.replace(/^www\./, "") || host.endsWith("." + x.replace(/^www\./, ""))))
    return `${host || input.merchant} isn't on their allowed sellers list (${s.merchants.join(", ")}).`;
  return "";
}
async function issueToken(u, input, approvedBy) {
  const token = "stt_" + rid(16);
  const rec = { u, merchant: String(input.merchant || "").slice(0, 120), merchant_url: String(input.merchant_url || "").slice(0, 300),
    item: String(input.item || "").slice(0, 300), why: String(input.why || "").slice(0, 500), max_cents: Math.round(Number(input.amount_cents)),
    currency: "usd", expires: Date.now() + 60 * 60 * 1000, used: false, approvedBy, at: now(), seller_profile: String(input.seller_profile || "") };
  await setJ(`token/${sha(token)}`, rec);
  const m = await monthSpend(u);
  m.cents += rec.max_cents;            // held against the month until it's used or expires
  m.items.push({ at: rec.at, item: rec.item, merchant: rec.merchant, cents: rec.max_cents, token: sha(token).slice(0, 12), status: "held" });
  await setJ(monthKey(u), m);
  await audit(u, "spend.token_issued", { merchant: rec.merchant, item: rec.item, cents: rec.max_cents, approvedBy, token: sha(token).slice(0, 12) });
  return { token, rec };
}

// Turning a spending token into a payment the seller can take, without anyone seeing a card number.
// Rail 1 (sellers that take agent payments): a single-use Stripe Issuing card capped at this amount,
//   wrapped in a Stripe Shared Payment Token that only this seller can charge.
// Rail 2 (ordinary checkout pages): Steward fills the cart, then hands the payment step to the person
//   on a live view of his browser; they pay with their own card or Apple Pay themselves.
async function stripe(key, path, params, version) {
  const body = new URLSearchParams();
  const add = (k, v) => { if (v === undefined || v === null || v === "") return; if (typeof v === "object") { for (const [kk, vv] of Object.entries(v)) add(`${k}[${kk}]`, vv); } else body.append(k, String(v)); };
  for (const [k, v] of Object.entries(params || {})) add(k, v);
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded", ...(version ? { "stripe-version": version } : {}) }, body, signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message || `Stripe ${r.status}`);
  return d;
}
export async function stripeKeyFor(u, isOwner) {
  const g = await grantsFor(u, isOwner);
  return (g.spend.stripe && unseal(g.spend.stripe)) || (isOwner ? env("STRIPE_ISSUING_KEY") : "");
}
export async function redeemToken(token, opts = {}) {
  const rec = await getJ(`token/${sha(token)}`);
  if (!rec) return { ok: false, error: "Unknown spending token." };
  if (rec.used) return { ok: false, error: "This spending token was already used." };
  if (Date.now() > rec.expires) return { ok: false, error: "This spending token has expired. Ask for a new one." };
  if (opts.dry) { rec.used = true; await setJ(`token/${sha(token)}`, rec); return { ok: true, rail: "test" }; }
  const isOwner = !!opts.isOwner;
  const key = await stripeKeyFor(rec.u, isOwner);
  if (!key || !rec.seller_profile) {
    rec.used = true; rec.rail = "handoff"; await setJ(`token/${sha(token)}`, rec);
    await audit(rec.u, "spend.handoff", { merchant: rec.merchant, cents: rec.max_cents, token: sha(token).slice(0, 12) });
    return { ok: true, rail: "handoff", max_cents: rec.max_cents,
      note: "Fill the cart and checkout details, then call steward_request_signin with purpose \"pay\" for the checkout page. They pay on the live view themselves; check the total is at most the approved amount before you hand over." };
  }
  // Rail 1: Stripe Issuing single-use card → PaymentMethod → Shared Payment Token for this seller only.
  const g = await grantsFor(rec.u, isOwner);
  let holder = g.spend.cardholder || "";
  if (!holder) throw new Error("No Stripe Issuing cardholder is set on their permission form yet.");
  const card = await stripe(key, "issuing/cards", { cardholder: holder, currency: "usd", type: "virtual", status: "active",
    "lifecycle_controls[cancel_after][payment_count]": 1, "spending_controls[spending_limits][0][amount]": rec.max_cents,
    "spending_controls[spending_limits][0][interval]": "per_authorization", "metadata[steward_token]": sha(token).slice(0, 24) });
  const ver = env("STRIPE_SPT_VERSION") || "2026-04-22.preview";
  const pm = await stripe(key, "payment_methods", { type: "card", "card[issuing_card]": card.id }, ver);
  const spt = await stripe(key, "shared_payment/issued_tokens", { payment_method: pm.id, "seller_details[network_business_profile]": rec.seller_profile,
    "usage_limits[currency]": "usd", "usage_limits[max_amount]": rec.max_cents, "usage_limits[expires_at]": Math.floor(rec.expires / 1000) }, ver);
  rec.used = true; rec.rail = "stripe_spt"; rec.card = card.id; rec.spt = spt.id;
  await setJ(`token/${sha(token)}`, rec);
  await audit(rec.u, "spend.spt_issued", { merchant: rec.merchant, cents: rec.max_cents, card: card.id, spt: spt.id });
  return { ok: true, rail: "stripe_spt", shared_payment_token: spt.id, max_cents: rec.max_cents,
    note: "Give this shared payment token to the seller's agent checkout (MPP: retry the 402 with it; UCP: com.stripe.payments). It works only at this seller, only up to the approved amount, and expires in an hour." };
}
// Stripe's real-time check on every charge to one of these cards: approve only within the token's amount.
export async function issuingAuthorize(evt) {
  const a = evt?.data?.object || {};
  const want = Number(a.pending_request?.amount || 0);
  const t = a.card?.metadata?.steward_token;
  if (!t) return { approved: false };
  const keys = await listKeys("token/");
  for (const k of keys) {
    if (!k.slice(6).startsWith(t)) continue;
    const rec = await getJ(k);
    const ok = !!rec && want > 0 && want <= rec.max_cents;
    await audit(rec?.u || "unknown", ok ? "spend.charge_approved" : "spend.charge_declined", { cents: want, merchant: a.merchant_data?.name || "", card: a.card?.id });
    return { approved: ok };
  }
  return { approved: false };
}

// ---------- Sign-in hand-off: they sign in themselves on a live view of his browser ----------
export function handoffLinks(id, exp) {
  const base = env("STEWARD_AGENT_URL") || "https://steward-agent.netlify.app";
  const kp = sign(`p:${id}:${exp}`), kb = sign(`b:${id}:${exp}`);
  return { person: `${base}/signin.html#h=${id}&e=${exp}&k=${kp}`, relay: `${base}/.netlify/functions/agent-chat`, hand: id, exp, box_key: kb };
}
export async function handoffBox(b) {          // from the browser on his computer
  const id = String(b.hand || "").replace(/[^a-f0-9]/g, ""), exp = Number(b.e || b.exp);
  if (!id || Date.now() > exp || !signOk(`b:${id}:${exp}`, b.k)) return { ok: false, error: "bad or expired hand-off" };
  const h = (await getJ(`hand/${id}`)) || {};
  if (b.frame) await S().set(`handframe/${id}`, String(b.frame).slice(0, 3_000_000));
  const events = h.queue || [];
  await setJ(`hand/${id}`, { ...h, queue: [], url: String(b.url || h.url || "").slice(0, 500), title: String(b.title || h.title || "").slice(0, 200), w: b.w || h.w, hh: b.h || h.hh, seenAt: now() });
  return { ok: true, events, done: !!h.done };
}
export async function handoffPerson(b) {       // from the person's phone or computer
  const id = String(b.hand || "").replace(/[^a-f0-9]/g, ""), exp = Number(b.e || b.exp);
  if (!id || Date.now() > exp || !signOk(`p:${id}:${exp}`, b.k)) return { ok: false, error: "This sign-in link has expired. Ask Steward for a new one." };
  const h = (await getJ(`hand/${id}`)) || {};
  if (b.input) {
    const ev = b.input, ok = ["click", "type", "key", "scroll", "done"].includes(ev.type);
    if (ok) {
      h.queue = [...(h.queue || []), { type: ev.type, x: Number(ev.x) || 0, y: Number(ev.y) || 0, text: ev.type === "type" ? String(ev.text || "").slice(0, 500) : undefined, key: ev.type === "key" ? String(ev.key || "").slice(0, 20) : undefined, dy: Number(ev.dy) || 0 }].slice(-50);
      if (ev.type === "done") { h.done = true; await audit(h.u || "unknown", "signin.handed_back", { service: h.service }); }
      await setJ(`hand/${id}`, h);
    }
    return { ok };
  }
  const frame = await S().get(`handframe/${id}`).catch(() => null);
  return { ok: true, frame: frame || "", url: h.url || "", title: h.title || "", service: h.service || "", purpose: h.purpose || "", w: h.w, h: h.hh, seenAt: h.seenAt || "", done: !!h.done };
}

// ---------- The steward_* tools ----------
const T = (name, description, properties, required = []) => ({ type: "custom", name, description, input_schema: { type: "object", properties, required } });
const EVIDENCE = { type: "array", items: { type: "object", properties: { label: { type: "string" }, url: { type: "string", description: "Live URL, or a file path in /mnt/session/outputs/" } }, required: ["label", "url"] } };
export const OPS_TOOLS = [
  T("steward_permissions", "Read the person's permission form: what you (and your helpers) may do, sign in to and spend. Every steward_* tool enforces it.", {}),
  T("steward_project", "Keep an owned project's receipt current. Call with action 'start' or 'done' or 'blocked' for one milestone (with evidence when done), 'step' to log what you did, or 'add' to add a milestone you discovered.",
    { project_id: { type: "string" }, action: { type: "string", enum: ["start", "done", "blocked", "step", "add"] }, milestone: { type: "string", description: "Milestone title (as listed)" },
      note: { type: "string" }, evidence: EVIDENCE, done_when: { type: "string", description: "For 'add': how to tell it's done" } }, ["project_id", "action"]),
  T("steward_record_change", "Record a change to anything live (a website, an account, a setting, a file they rely on). phase 'plan' BEFORE the change (what, where, before-state, exact undo); go ahead only if it returns approved. phase 'done' after, with proof. phase 'undone' after reversing one.",
    { phase: { type: "string", enum: ["plan", "done", "undone", "failed"] }, change_id: { type: "string", description: "From the 'plan' result; required for done/undone/failed" },
      what: { type: "string" }, where: { type: "string", description: "Site, service or file" }, before: { type: "string", description: "The state before: deploy id, old value, backup file path" },
      after: { type: "string" }, undo: { type: "string", description: "Exact steps or command to reverse it" }, proof: EVIDENCE }, ["phase"]),
  T("steward_promise", "Record a promise you made them (anything you'll do or check later), or close one.",
    { promise: { type: "string" }, check_by: { type: "string", description: "ISO date" }, how: { type: "string", description: "How it will be checked" }, promise_id: { type: "string" }, outcome: { type: "string", enum: ["kept", "missed"] } }),
  T("steward_brief", "Update their brief from their own words: goals, taste, constraints, things already tried. Adds items; pass remove to drop one.",
    { goals: { type: "array", items: { type: "string" } }, taste: { type: "array", items: { type: "string" } }, constraints: { type: "array", items: { type: "string" } }, tried: { type: "array", items: { type: "string" } }, remove: { type: "string" } }),
  T("steward_learn", "When they correct you, save the lasting rule (one sentence, e.g. 'Use their logo's navy, not bright blue'). It applies in every chat from now on.", { lesson: { type: "string" } }, ["lesson"]),
  T("steward_watch_site", "Add (or remove) a website to the watchdog, which checks it around the clock and tells you and them when it goes down.", { url: { type: "string" }, name: { type: "string" }, remove: { type: "boolean" } }, ["url"]),
  T("steward_request_signin", "Ask them to sign in (or pay) themselves on a live view of your browser. Needs browser use on their form. Start your browser with the hand-off details this returns; give them the link. You never see or type their password or card.",
    { service: { type: "string", description: "Site, e.g. app.netlify.com" }, url: { type: "string" }, why: { type: "string" }, purpose: { type: "string", enum: ["signin", "pay"] } }, ["service", "why"]),
  T("steward_request_purchase", "Ask to buy something. You get a spending token only within their caps and allowed sellers; above their auto-approve amount they approve it in the chat first. Never ask for or type a card number.",
    { merchant: { type: "string" }, merchant_url: { type: "string" }, item: { type: "string" }, amount_cents: { type: "integer", description: "Total including tax and shipping, in cents" }, why: { type: "string" },
      seller_profile: { type: "string", description: "The seller's Stripe network business profile (profile_...) if their checkout takes agent payments" } }, ["merchant", "item", "amount_cents", "why"]),
  T("steward_archive", "Search or open the person's archive: past chats and projects they brought over from Claude, ChatGPT and other assistants. Use it when they refer to earlier work, a past decision, or 'what we did before'. 'search' with a query returns matches; 'read' with an id returns the digest and the conversation itself (long ones come in parts).",
    { action: { type: "string", enum: ["search", "read"] }, query: { type: "string" }, id: { type: "string" }, part: { type: "integer" } }, ["action"]),
  T("steward_redeem_token", "Turn an approved spending token into a payment: a Stripe shared payment token for agent-ready sellers, or the pay-it-yourself hand-off for ordinary checkouts.", { token: { type: "string" } }, ["token"]),
];
export const OPS_NAMES = new Set(OPS_TOOLS.map((t) => t.name));

// Runs a steward_* tool. Returns {text} (answer now) or {ask:{text}} (the person must say allow/deny first).
export async function runOpsTool(ctx, name, input = {}) {
  const { u, isOwner } = ctx;
  const g = await grantsFor(u, isOwner);
  const ok = (o) => ({ text: typeof o === "string" ? o : JSON.stringify(o) });
  const no = (t) => ({ text: t, error: true });
  switch (name) {
    case "steward_permissions": return ok(grantsSummary(g));
    case "steward_project": {
      const p = await getProject(u, String(input.project_id || ""));
      if (!p) return no("No project with that id. Your owned projects are listed in your notes.");
      const title = String(input.milestone || "").trim().toLowerCase();
      let m = p.milestones.find((x) => x.title.toLowerCase() === title) || p.milestones.find((x) => title && x.title.toLowerCase().includes(title));
      if (input.action === "add") {
        if (!input.milestone) return no("Name the milestone.");
        p.milestones.push({ title: String(input.milestone).slice(0, 200), done_when: String(input.done_when || "").slice(0, 400), status: "todo", evidence: [] });
      } else if (input.action === "step") {
        p.steps = [...(p.steps || []), { at: now(), text: String(input.note || "").slice(0, 500) }].slice(-200);
      } else {
        if (!m) return no(`No milestone called "${input.milestone}". Milestones: ${p.milestones.map((x) => x.title).join(" | ")}`);
        if (input.action === "done" && !(Array.isArray(input.evidence) && input.evidence.length)) return no("A milestone is done only with evidence they can open. Add evidence (live URL, output file, screenshot).");
        m.status = input.action === "start" ? "doing" : input.action;
        if (input.action === "start") m.startedAt = now();
        if (input.action === "done") { m.finishedAt = now(); m.evidence = [...(m.evidence || []), ...input.evidence].slice(0, 20); }
        if (input.note) m.note = String(input.note).slice(0, 500);
        p.steps = [...(p.steps || []), { at: now(), text: `${m.title}: ${m.status}${input.note ? " — " + input.note : ""}` }].slice(-200);
      }
      await saveProject(u, p);
      await audit(u, "project." + input.action, { project: p.id, milestone: m?.title || input.milestone || "", evidence: input.evidence || [] });
      const left = p.milestones.filter((x) => x.status !== "done").length;
      return ok(`Saved. ${left} milestone(s) left.`);
    }
    case "steward_record_change": {
      const phase = input.phase;
      if (phase === "plan") {
        if (!g.make_changes) {
          await audit(u, "change.refused", { what: input.what, where: input.where, why: "make_changes is off" });
          return no("Not approved: their permission form doesn't let you change live things. Tell them exactly what you'd change and why, and ask them to allow it (or turn on 'Change live things' in Control → Permissions).");
        }
        if (!input.what || !input.where || !input.undo) return no("Give what, where, before and undo before changing anything.");
        const id = "chg_" + rid(6);
        const c = { id, at: now(), what: String(input.what).slice(0, 500), where: String(input.where).slice(0, 300), before: String(input.before || "").slice(0, 1500),
          undo: String(input.undo).slice(0, 1500), status: "planned", session: ctx.session || "", chat: ctx.chat || "", project: ctx.project || "" };
        await setJ(`change/${u}/${id}`, c);
        await audit(u, "change.planned", { id, what: c.what, where: c.where });
        return ok(`approved. change_id ${id}. Make the change, check it from outside, then call phase "done" with proof.`);
      }
      const c = await getJ(`change/${u}/${String(input.change_id || "")}`);
      if (!c) return no("Unknown change_id. Record the plan first.");
      if (phase === "done" && !(Array.isArray(input.proof) && input.proof.length)) return no("Add proof: the live URL you checked and the screenshot you looked at.");
      c.status = phase; c[phase + "At"] = now();
      if (input.after) c.after = String(input.after).slice(0, 1500);
      if (input.proof) c.proof = [...(c.proof || []), ...input.proof].slice(0, 20);
      await setJ(`change/${u}/${c.id}`, c);
      await audit(u, "change." + phase, { id: c.id, what: c.what, proof: input.proof || [] });
      return ok("Recorded.");
    }
    case "steward_promise": {
      if (input.promise_id) {
        const p = await getJ(`promise/${u}/${input.promise_id}`);
        if (!p) return no("Unknown promise_id.");
        p.status = input.outcome === "missed" ? "missed" : "kept"; p.closedAt = now();
        await setJ(`promise/${u}/${p.id}`, p);
        await audit(u, "promise." + p.status, { id: p.id, promise: p.promise });
        return ok("Closed.");
      }
      if (!input.promise) return no("Say what you promised.");
      const id = "prm_" + rid(5);
      const p = { id, promise: String(input.promise).slice(0, 500), check_by: String(input.check_by || "").slice(0, 30), how: String(input.how || "").slice(0, 500), status: "open", created: now(), chat: ctx.chat || "" };
      await setJ(`promise/${u}/${id}`, p);
      await audit(u, "promise.made", { id, promise: p.promise, check_by: p.check_by });
      return ok(`Recorded as ${id}. The watchdog reminds you when it's due.`);
    }
    case "steward_brief": {
      const br = await briefFor(u);
      for (const k of ["goals", "taste", "constraints", "tried"]) for (const x of (input[k] || [])) if (x && !br[k].includes(x)) br[k].push(String(x).slice(0, 300));
      if (input.remove) for (const k of ["goals", "taste", "constraints", "tried"]) br[k] = br[k].filter((x) => x !== input.remove);
      for (const k of ["goals", "taste", "constraints", "tried"]) br[k] = br[k].slice(-30);
      br.updated = now();
      await setJ(`brief/${u}`, br);
      await audit(u, "brief.updated", { added: input });
      return ok("Brief updated.");
    }
    case "steward_archive": {
      const A = await import("./archive.mjs");
      if (input.action === "read") {
        const d = await A.readArchive(u, String(input.id || ""), Number(input.part || 0));
        if (!d) return no("No archived item with that id. Search first.");
        return ok(JSON.stringify({ title: d.title, date: d.date, project: d.project, summary: d.summary, decisions: d.decisions, open: d.open, part: d.part, parts: d.parts, conversation: d.text }));
      }
      const hits = await A.searchArchive(u, String(input.query || ""), 8);
      return ok(hits.length ? JSON.stringify(hits) : "Nothing in their archive matches that. Try other words, or ask them.");
    }
    case "steward_learn": return ok((await addLesson(u, input.lesson, "steward")) ? "Learned. It applies in every chat now." : "Already known.");
    case "steward_watch_site": {
      let list = await watchFor(u);
      const url = /^https?:\/\//.test(input.url) ? String(input.url) : `https://${input.url}`;
      list = list.filter((w) => w.url !== url);
      if (!input.remove) list.push({ url, name: String(input.name || hostOf(url)).slice(0, 100), status: "pending", added: now() });
      await setJ(`watch/${u}`, list.slice(-50));
      await audit(u, input.remove ? "watch.removed" : "watch.added", { url });
      return ok(input.remove ? "Removed from the watchdog." : "The watchdog checks it every 10 minutes now.");
    }
    case "steward_request_signin": {
      if (!g.browser_use) return no("Their permission form doesn't allow you to work in websites in your browser. Ask them to turn on 'Work in websites' in Control → Permissions.");
      const host = hostOf(input.url || input.service);
      const allowed = g.signin_services.includes("*") || g.signin_services.some((x) => host === x || host.endsWith("." + x));
      if (!allowed && input.purpose !== "pay") return no(`${host} isn't on their sign-in list. Ask them to add it in Control → Permissions (Sites you may sign in to).`);
      return { ask: { text: `I'd like you to ${input.purpose === "pay" ? "pay" : "sign in"} on **${host}** yourself, on a live view of my browser: ${String(input.why || "").slice(0, 300)}\n\nYou type your own ${input.purpose === "pay" ? "payment details" : "password"}; I never see them. Reply **allow** and I'll give you the link, or **deny**.` } };
    }
    case "steward_request_purchase": {
      const m = await monthSpend(u);
      const problem = spendCheck(g, m, input);
      if (problem) { await audit(u, "spend.refused", { merchant: input.merchant, item: input.item, cents: input.amount_cents, why: problem }); return no(problem); }
      if (Number(input.amount_cents) <= g.spend.auto_approve_under) {
        const { token, rec } = await issueToken(u, input, "auto (under their approval amount)");
        return ok({ approved: true, spending_token: token, max_cents: rec.max_cents, expires_in_minutes: 60, next: "Call steward_redeem_token when you're at the checkout." });
      }
      return { ask: { text: `May I buy this?\n- **${input.item}** from **${input.merchant}**${input.merchant_url ? ` (${hostOf(input.merchant_url)})` : ""}\n- Total: **${usd(input.amount_cents)}**\n- Why: ${String(input.why).slice(0, 300)}\n\nThis month so far: ${usd(m.cents)} of ${usd(g.spend.per_month)}. Reply **allow** to approve this one purchase, or **deny**.` } };
    }
    case "steward_redeem_token": {
      try { return ok(await redeemToken(String(input.token || ""), { isOwner })); }
      catch (err) { await audit(u, "spend.redeem_failed", { error: String(err?.message || err) }); return no(`The payment rail answered: ${err?.message || err}. Use the pay-it-yourself hand-off instead (steward_request_signin with purpose "pay").`); }
    }
  }
  return no("Unknown tool.");
}

// The person answered allow/deny to a steward_* ask. Runs at most once per tool call.
export async function answerOpsAsk(ctx, e, allowed) {
  const key = `answered/${e.id}`;
  const done = await getJ(key);
  if (done) return done;
  const { u, isOwner } = ctx;
  const input = e.input || {};
  let text;
  if (!allowed) {
    text = "They said no. Don't do it; ask what they'd prefer.";
    await audit(u, e.name === "steward_request_purchase" ? "spend.declined_by_person" : "signin.declined_by_person", { input: { ...input, why: undefined } });
  } else if (e.name === "steward_request_purchase") {
    const g = await grantsFor(u, isOwner);
    const problem = spendCheck(g, await monthSpend(u), input);
    if (problem) text = problem;
    else {
      const { token, rec } = await issueToken(u, input, "the person, in chat");
      text = JSON.stringify({ approved: true, spending_token: token, max_cents: rec.max_cents, expires_in_minutes: 60, next: "Call steward_redeem_token when you're at the checkout." });
    }
  } else if (e.name === "steward_request_signin") {
    const id = rid(12), exp = Date.now() + 30 * 60 * 1000;
    const L = handoffLinks(id, exp);
    await setJ(`hand/${id}`, { u, service: hostOf(input.url || input.service), purpose: input.purpose || "signin", queue: [], at: now() });
    await audit(u, "signin.handoff_opened", { service: hostOf(input.url || input.service), purpose: input.purpose || "signin" });
    text = JSON.stringify({ approved: true, give_them_this_link: L.person,
      start_browser: `python3 steward_browser.py handoff --url "${input.url || "https://" + hostOf(input.service)}" --relay ${L.relay} --hand ${L.hand} --exp ${L.exp} --key ${L.box_key}`,
      note: "Run start_browser from the browser skill folder (it streams your browser to them and plays back their taps and typing). Tell them to open the link. It ends when they tap 'Hand back to Steward'. Their login then stays in your browser profile for this chat." });
  }
  const result = { content: [{ type: "text", text }] };
  await setJ(key, result);
  return result;
}

// ---------- Self-test: run regularly by the watchdog ----------
export async function selfTest() {
  const u = "selftest-" + rid(4);
  const results = [];
  const t = async (name, fn) => { try { const r = await fn(); results.push({ name, ok: r === true, detail: r === true ? "" : String(r) }); } catch (err) { results.push({ name, ok: false, detail: String(err?.message || err) }); } };
  const ctx = { u, isOwner: false };
  await t("Spending is refused while it's off", async () => !!(await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", item: "y", amount_cents: 500, why: "test" })).error || "allowed with spending off");
  await setJ(`grants/${u}`, { ...DEFAULT_GRANTS, spend: { ...DEFAULT_GRANTS.spend, on: true, per_purchase: 1000, per_month: 1500, auto_approve_under: 600, merchants: ["example.com"] } });
  await t("Per-purchase cap holds", async () => !!(await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", merchant_url: "https://example.com", item: "y", amount_cents: 1200, why: "t" })).error || "over-cap purchase allowed");
  await t("Only allowed sellers", async () => !!(await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", merchant_url: "https://other.com", item: "y", amount_cents: 300, why: "t" })).error || "other seller allowed");
  let token = "";
  await t("Small purchase gets a token", async () => { const r = await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", merchant_url: "https://shop.example.com", item: "y", amount_cents: 500, why: "t" }); token = JSON.parse(r.text).spending_token || ""; return !!token || r.text; });
  await t("Bigger purchase needs their approval", async () => !!(await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", merchant_url: "https://example.com", item: "y", amount_cents: 900, why: "t" })).ask || "no approval asked");
  await t("Monthly cap holds", async () => { await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", merchant_url: "https://example.com", item: "y", amount_cents: 500, why: "t" }); return !!(await runOpsTool(ctx, "steward_request_purchase", { merchant: "x", merchant_url: "https://example.com", item: "y", amount_cents: 600, why: "t" })).error || "month cap passed"; });
  await t("A token works once", async () => { const a = await redeemToken(token, { dry: true }); const b = await redeemToken(token, { dry: true }); return (a.ok && !b.ok) || "token reused"; });
  await t("Live changes refused without permission", async () => !!(await runOpsTool(ctx, "steward_record_change", { phase: "plan", what: "a", where: "b", undo: "c" })).error || "change allowed");
  await t("Milestone needs proof", async () => { const p = { id: "p1", title: "t", milestones: [{ title: "m1", done_when: "x", status: "todo", evidence: [] }], steps: [] }; await saveProject(u, p); return !!(await runOpsTool(ctx, "steward_project", { project_id: "p1", action: "done", milestone: "m1" })).error || "done without proof"; });
  await t("Sign-in refused without browser permission", async () => !!(await runOpsTool(ctx, "steward_request_signin", { service: "example.com", why: "t" })).error || "sign-in allowed");
  await t("Forged hand-off key is rejected", async () => !(await handoffPerson({ hand: "abcd", e: Date.now() + 9999, k: "forged" })).ok || "forged key accepted");
  await t("Audit trail is intact", async () => { const v = await verifyAudit(u); return v.ok || v.why; });
  await t("Audit trail catches an edit", async () => { const k = (await listKeys(`audit/${u}/`))[0]; const e = await getJ(k); await setJ(k, { ...e, detail: { tampered: true } }); const v = await verifyAudit(u); return !v.ok || "edit not detected"; });
  await t("Saved keys are sealed", async () => unseal(seal("rk_test_x")) === "rk_test_x" || "seal failed");
  // Clean up the test person.
  for (const p of ["audit/", "project/", "token/", "change/", "promise/"]) for (const k of await listKeys(p + (p === "token/" ? "" : u + "/"))) { if (p !== "token/") await S().delete(k); else { const r = await getJ(k); if (r?.u === u) await S().delete(k); } }
  for (const k of [`grants/${u}`, `audit-head/${u}`, monthKey(u)]) await S().delete(k).catch(() => {});
  const out = { at: now(), ok: results.every((r) => r.ok), passed: results.filter((r) => r.ok).length, total: results.length, results };
  await setJ("tests/latest", out);
  await setJ(`tests/${out.at.slice(0, 10)}`, out);
  return out;
}
export const latestTests = () => getJ("tests/latest");
export { getJ, setJ, listKeys, rid, now, hostOf, usd };
