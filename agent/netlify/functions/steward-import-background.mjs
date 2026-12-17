// Digests an export someone brought over (Claude, ChatGPT, other assistants) into Steward's archive,
// their profile, brief and lessons. A background function: up to 15 minutes.
import { timingSafeEqual } from "node:crypto";
import { runImport } from "../lib/archive.mjs";
import * as ops from "../lib/ops.mjs";

export default async (req) => {
  const k = String(req.headers.get("x-steward-internal") || "");
  const want = process.env.STEWARD_INTERNAL_SECRET || "";
  if (!want || k.length !== want.length || !timingSafeEqual(Buffer.from(k), Buffer.from(want))) return new Response("no", { status: 403 });
  let b = {};
  try { b = await req.json(); } catch {}
  const u = String(b.u || "");
  const data = u && (await ops.getJ(`import-pending/${u}`));
  if (!data) return new Response("nothing");
  const status = (s) => ops.setJ(`import-status/${u}`, { ...s, at: ops.now() });
  try {
    await status({ state: "working", done: 0, total: 0 });
    const out = await runImport(u, data, (done, total) => status({ state: "working", done, total }));
    await status({ state: "done", ...out });
    await ops.setJ(`import-pending/${u}`, null);
    await ops.audit(u, "archive.imported", out).catch(() => {});
    await ops.notify(u, "", `📚 I've finished studying what you brought over: ${out.imported} of ${out.total} chats and projects. ${out.profile ? "I've updated my understanding of how you work, your brief and my lessons — you can see them in Control → Brief & lessons." : ""} Ask me about any of it.`);
  } catch (err) {
    console.error("import", err);
    await status({ state: "failed", error: String(err?.message || err).slice(0, 300) });
  }
  return new Response("ok");
};
