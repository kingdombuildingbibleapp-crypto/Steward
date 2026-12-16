// Steward's watchdog: every 10 minutes it moves owned projects forward, finishes background work
// (undos, follow-ups), checks watched websites, reminds Steward of promises that are due, and once a
// day runs the self-test of permissions, spending caps, tokens and the audit trail.
export default async () => {
  const url = (process.env.STEWARD_AGENT_URL || "https://steward-agent.netlify.app") + "/.netlify/functions/agent-chat";
  for (let pass = 0; pass < 2; pass++) {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-steward-internal": process.env.STEWARD_INTERNAL_SECRET || "" },
      body: JSON.stringify({ watch: true, pass }) }).catch((err) => ({ ok: false, text: async () => String(err) }));
    console.log("watch pass", pass, r.ok, (await r.text()).slice(0, 300));
  }
  return new Response("ok");
};
export const config = { schedule: "*/10 * * * *" };
