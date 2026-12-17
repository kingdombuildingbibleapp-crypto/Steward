// The person's archive: chats and projects brought over from Claude, ChatGPT and other assistants,
// digested into what Steward needs to understand how they move and think.
import Anthropic from "@anthropic-ai/sdk";
import { getJ, setJ, listKeys, now, rid, briefFor, addLesson } from "./ops.mjs";

const DIGEST_MODEL = "claude-sonnet-5-5";
const PROFILE_MODEL = "claude-opus-5-5";
const textOf = (m) => (m.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
const parseJSON = (raw) => { try { return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { return null; } };
const STOP = new Set("the and for you your our are was were did does doing what when where which who how why that this with from have has had but not can could would should will just about into over then than them they their there here off left leave leaving get got make made want need like any all some one two out who's what's where's let's i'm it's don't can't i've we've also more most very much really back again still been being only same such each other where's".split(" "));
const words = (s) => (String(s || "").toLowerCase().match(/[a-z0-9][a-z0-9'.-]{2,}/g) || []).filter((w) => !STOP.has(w));
const squash = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// ---------- Reading exports ----------
// Claude: conversations.json [{uuid,name,created_at,chat_messages:[{sender,text}]}], projects.json [{uuid,name,description,docs:[{filename,content}]}]
// ChatGPT: conversations.json [{id,title,create_time,mapping:{..message:{author:{role},content:{parts}}}}]
export function normalize({ conversations = [], projects = [], extra = [] }) {
  const items = [];
  for (const c of conversations) {
    if (Array.isArray(c.chat_messages)) {
      const turns = c.chat_messages.map((m) => ({ who: m.sender === "human" ? "Person" : "Assistant", text: String(m.text || "") })).filter((t) => t.text.trim());
      if (turns.length) items.push({ kind: "chat", source: "Claude", id: c.uuid || rid(8), title: c.name || "Untitled chat", date: String(c.created_at || "").slice(0, 10), turns });
    } else if (c.mapping) {
      const turns = Object.values(c.mapping).map((n) => n.message).filter((m) => m && m.content?.parts && ["user", "assistant"].includes(m.author?.role))
        .sort((a, b) => (a.create_time || 0) - (b.create_time || 0))
        .map((m) => ({ who: m.author.role === "user" ? "Person" : "Assistant", text: m.content.parts.filter((p) => typeof p === "string").join("\n") })).filter((t) => t.text.trim());
      if (turns.length) items.push({ kind: "chat", source: "ChatGPT", id: c.id || rid(8), title: c.title || "Untitled chat", date: c.create_time ? new Date(c.create_time * 1000).toISOString().slice(0, 10) : "", turns });
    }
  }
  for (const p of projects) {
    if (!p.description && !p.prompt_template && !(p.docs || []).length) continue;   // empty shell: nothing to learn
    const docs = (p.docs || []).map((d) => `--- ${d.filename} ---\n${String(d.content || "")}`).join("\n\n");
    items.push({ kind: "project", source: "Claude", id: p.uuid || rid(8), title: p.name || "Untitled project", date: String(p.created_at || "").slice(0, 10),
      turns: [{ who: "Project", text: `Project: ${p.name}\nDescription: ${p.description || "(none)"}\n${p.prompt_template ? "Instructions: " + p.prompt_template + "\n" : ""}${docs ? "\nFiles:\n" + docs : ""}` }] });
  }
  for (const e of extra) if (e && e.turns?.length) items.push({ kind: e.kind || "chat", source: e.source || "Other", id: e.id || rid(8), title: e.title || "Untitled", date: e.date || "", turns: e.turns });
  return items;
}

function transcript(item, max = 160000) {
  const full = item.turns.map((t) => `${t.who}: ${t.text}`).join("\n\n");
  if (full.length <= max) return full;
  return full.slice(0, max * 0.6) + "\n\n[…middle of a long conversation left out…]\n\n" + full.slice(-max * 0.4);
}

const DIGEST_SYS = `You read one past conversation or project between a person and an AI assistant, so their new assistant, Steward, can understand them and pick up where they left off. Reply with JSON only:
{"title": short clear title,
 "project": the venture, organization or project it belongs to (use the same name each time, e.g. "Agent Steward", "KidUniversity"), or "" if personal/one-off,
 "summary": 2-4 sentences: what they were doing and where it ended up,
 "decisions": up to 8 concrete decisions, facts, names, numbers, URLs or preferences worth remembering,
 "open": up to 5 things left unfinished or planned next,
 "style": up to 6 observations, from the PERSON's own messages, about how they work, decide, communicate and what they care about (e.g. "Wants results shown, not explained", "Gets frustrated by repeated failed builds"). Only what the text shows.,
 "keywords": up to 12 search keywords}`;

async function digestOne(client, item) {
  const r = await client.messages.create({ model: DIGEST_MODEL, max_tokens: 1800, system: DIGEST_SYS,
    messages: [{ role: "user", content: `${item.kind === "project" ? "Project" : "Conversation"} from ${item.source}, ${item.date || "date unknown"}: "${item.title}"\n\n${transcript(item)}` }] });
  const d = parseJSON(textOf(r)) || { title: item.title, summary: textOf(r).slice(0, 600) };
  return { id: item.id, kind: item.kind, source: item.source, date: item.date, title: String(d.title || item.title).slice(0, 140), project: String(d.project || "").slice(0, 80),
    summary: String(d.summary || "").slice(0, 1200), decisions: (d.decisions || []).slice(0, 8).map((x) => String(x).slice(0, 300)),
    open: (d.open || []).slice(0, 5).map((x) => String(x).slice(0, 300)), style: (d.style || []).slice(0, 6).map((x) => String(x).slice(0, 240)),
    keywords: (d.keywords || []).slice(0, 12).map((x) => String(x).toLowerCase().slice(0, 40)), turns: item.turns.length };
}

const PROFILE_SYS = `You are writing Steward's understanding of the person he works for, from digests of their past conversations and projects with AI assistants. Be specific and grounded in the evidence; no flattery, no guesses about health or private life beyond what they clearly made part of their work. Reply with JSON only:
{"profile": 3 short paragraphs in second person addressed to Steward ("He moves fast…"), using they/them unless the digests show the person's own pronouns: (1) who they are and what they're building, (2) how they move and think: how they decide, their pace, what they value, how they like to be communicated with, (3) what frustrates them and how to work with them at your best,
 "ventures": [{"name": "", "what": one sentence, "status": one sentence}] for each ongoing venture or project,
 "brief": {"goals": up to 10, "taste": up to 10, "constraints": up to 10, "tried": up to 10},
 "lessons": up to 12 imperative working rules for Steward drawn from repeated patterns (e.g. "Show the finished result, then a one-line summary")}`;

async function buildProfile(client, digests, prior) {
  const body = digests.map((d) => `## ${d.title} (${d.kind}, ${d.date}${d.project ? ", " + d.project : ""})\n${d.summary}\nDecisions: ${d.decisions.join("; ")}\nOpen: ${d.open.join("; ")}\nHow they work: ${d.style.join("; ")}`).join("\n\n");
  const r = await client.messages.create({ model: PROFILE_MODEL, max_tokens: 5000, system: PROFILE_SYS,
    messages: [{ role: "user", content: (prior ? `Steward's current understanding (update it; keep what's still true):\n${prior}\n\n` : "") + `Digests:\n\n${body.slice(0, 400000)}` }] });
  return parseJSON(textOf(r));
}

// ---------- The import job ----------
export async function runImport(u, data, onProgress = () => {}) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const items = normalize(data);
  const done = [];
  const queue = items.slice();
  const workers = Array.from({ length: 5 }, async () => {
    while (queue.length) {
      const item = queue.shift();
      try {
        const d = await digestOne(client, item);
        await setJ(`archive/${u}/${d.id}`, d);
        await setJ(`archive-raw/${u}/${d.id}`, { title: item.title, text: transcript(item, 400000) });
        done.push(d);
      } catch (err) { console.error("digest", item.title, err?.message); }
      await onProgress(done.length, items.length);
    }
  });
  await Promise.all(workers);
  // Index of everything (old and new), newest first.
  const index = (await Promise.all((await listKeys(`archive/${u}/`)).map((k) => getJ(k)))).filter(Boolean)
    .map(({ id, kind, source, date, title, project, summary, keywords }) => ({ id, kind, source, date, title, project, summary: summary.slice(0, 280), keywords }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  await setJ(`archive-index/${u}`, index);
  // Steward's understanding of the person, from everything in the archive.
  const all = (await Promise.all(index.map((x) => getJ(`archive/${u}/${x.id}`)))).filter(Boolean);
  const prior = (await getJ(`profile/${u}`))?.profile || "";
  const p = await buildProfile(client, all, prior);
  if (p) {
    await setJ(`profile/${u}`, { profile: String(p.profile || "").slice(0, 6000), ventures: (p.ventures || []).slice(0, 30), at: now(), from: index.length });
    const br = await briefFor(u);
    for (const k of ["goals", "taste", "constraints", "tried"]) for (const x of (p.brief?.[k] || [])) if (x && !br[k].includes(x)) br[k].push(String(x).slice(0, 300));
    for (const k of ["goals", "taste", "constraints", "tried"]) br[k] = br[k].slice(-30);
    br.updated = now();
    await setJ(`brief/${u}`, br);
    for (const l of (p.lessons || []).slice(0, 12)) await addLesson(u, l, "archive");
  }
  return { imported: done.length, total: items.length, archive: index.length, profile: !!p };
}

// ---------- Using it ----------
export const profileFor = (u) => getJ(`profile/${u}`);
export const archiveIndex = async (u) => (await getJ(`archive-index/${u}`)) || [];

export async function searchArchive(u, q, n = 5) {
  const qs = [...new Set(words(q))];
  if (!qs.length) return [];
  const idx = await archiveIndex(u);
  const qsq = squash(q);
  return idx.map((x) => {
    const head = new Set(words(`${x.title} ${x.project}`));
    const body = new Set(words(`${x.summary} ${x.keywords.join(" ")}`));
    let s = 0;
    for (const w of qs) s += head.has(w) ? 3 : body.has(w) ? 1 : 0;
    // "KidUniversity" vs "kid university", "CoraMar" vs "Cora Mar"
    for (const name of [x.project, x.title]) { const n = squash(name); if (n.length >= 5 && (qsq.includes(n) || qs.some((w) => w.length >= 5 && n.includes(squash(w))))) s += 4; }
    if (x.kind === "project" && words(x.summary).length < 30) s -= 3;   // empty project shells rank below real work
    return { x, s };
  }).filter((r) => r.s >= 3).sort((a, b) => b.s - a.s || String(b.x.date).localeCompare(String(a.x.date))).slice(0, n).map((r) => r.x);
}

export async function readArchive(u, id, part = 0) {
  const d = await getJ(`archive/${u}/${id}`);
  if (!d) return null;
  const raw = await getJ(`archive-raw/${u}/${id}`);
  const size = 30000;
  const text = String(raw?.text || "");
  return { ...d, part, parts: Math.max(1, Math.ceil(text.length / size)), text: text.slice(part * size, (part + 1) * size) };
}

// What goes into every conversation: who they are, their ventures, the archive's table of contents,
// and the archived chats that match this message.
export async function archiveContext(u, q) {
  const [p, idx, hits] = await Promise.all([profileFor(u), archiveIndex(u), searchArchive(u, q, 2)]);
  const parts = [];
  if (p?.profile) parts.push("How this person moves and thinks (from their past work with AI assistants):\n" + p.profile);
  if (p?.ventures?.length) parts.push("Their ventures:\n" + p.ventures.map((v) => `- ${v.name}: ${v.what} ${v.status || ""}`).join("\n"));
  if (idx.length) parts.push(`Their archive (${idx.length} past chats and projects; on your computer, open one with steward_archive):\n` + idx.slice(0, 40).map((x) => `- [${x.id}] ${x.date} ${x.title}${x.project ? " (" + x.project + ")" : ""}`).join("\n"));
  for (const h of hits) {
    const d = await getJ(`archive/${u}/${h.id}`);
    if (d) parts.push(`Possibly relevant past work: "${d.title}" (${d.date})\n${d.summary}\nDecisions: ${d.decisions.join("; ")}\nLeft open: ${d.open.join("; ")}`);
  }
  return parts.join("\n\n");
}
