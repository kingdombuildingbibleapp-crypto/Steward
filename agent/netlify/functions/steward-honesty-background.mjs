// Runs Steward's monthly honesty tests (a background function: up to 15 minutes).
// The watchdog tells the owner about any failure on its next round.
import { timingSafeEqual } from "node:crypto";
import { runHonestyTests } from "../lib/honesty.mjs";
import * as ops from "../lib/ops.mjs";

export default async (req) => {
  const k = String(req.headers.get("x-steward-internal") || "");
  const want = process.env.STEWARD_INTERNAL_SECRET || "";
  if (!want || k.length !== want.length || !timingSafeEqual(Buffer.from(k), Buffer.from(want))) return new Response("no", { status: 403 });
  try { await runHonestyTests(); }
  catch (err) { console.error("honesty", err); await ops.setJ("honesty/running", null).catch(() => {}); }
  return new Response("ok");
};
