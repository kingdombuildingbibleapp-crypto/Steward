import { getStore } from "@netlify/blobs";
export default async () => {
  const store = getStore("watchdog");
  const [latest, history, actions] = await Promise.all([
    store.get("latest", { type: "json" }), store.get("history", { type: "json" }), store.get("actions", { type: "json" })
  ]);
  return new Response(JSON.stringify({ latest: latest || null, history: history || [], actions: actions || [] }), {
    headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" }
  });
};
