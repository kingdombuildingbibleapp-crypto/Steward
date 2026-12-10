// Runs the watchdog on demand. Requires ?key=<RUN_KEY> so strangers can't trigger it.
import watchdog from "./watchdog.mjs";
export default async (req) => {
  const key = new URL(req.url).searchParams.get("key") || "";
  if (!process.env.RUN_KEY || key !== process.env.RUN_KEY) return new Response("Not allowed", { status: 403 });
  return watchdog();
};
