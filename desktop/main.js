// Steward for desktop: the full Steward app in a window, plus a "Talk to Steward" panel on a hotkey,
// a tray (menu bar) icon, desktop notifications for his messages, and voice through NVIDIA speech (Riva / NIM)
// on your own NVIDIA machine, or through your Steward voice account when there isn't one.
const { app, BrowserWindow, Tray, Menu, globalShortcut, Notification, shell, ipcMain, session, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");

const SITE = "https://agent-steward.com/";
const AGENT = "https://steward-agent.netlify.app/.netlify/functions/agent-chat";
const CONNECT = "https://steward-connect.netlify.app/.netlify/functions/steward-ask";
const HOTKEY = "CommandOrControl+Shift+Space";

let win = null, talk = null, tray = null, quitting = false;
const seen = new Set();

// ---------- settings (kept in the app's own folder) ----------
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
function loadSettings() {
  try { return { nimUrl: "", nimVoice: "", speakReplies: true, notify: true, ...JSON.parse(fs.readFileSync(settingsFile(), "utf8")) }; }
  catch { return { nimUrl: "", nimVoice: "", speakReplies: true, notify: true }; }
}
function saveSettings(s) { fs.mkdirSync(app.getPath("userData"), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); }

// ---------- windows ----------
function createMain() {
  win = new BrowserWindow({
    width: 1200, height: 820, minWidth: 380, minHeight: 500, title: "Steward",
    icon: path.join(__dirname, "build", "icon.png"), backgroundColor: "#0f1720",
    webPreferences: { partition: "persist:steward", contextIsolation: true, sandbox: true },
  });
  win.loadURL(SITE);
  // Links to other sites open in your normal browser; Steward's own pages stay here.
  // New windows (Google connect, downloads, other sites) open in your normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(SITE)) { e.preventDefault(); shell.openExternal(url); } });
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
}

function createTalk() {
  talk = new BrowserWindow({
    width: 460, height: 560, show: false, resizable: true, alwaysOnTop: true, title: "Talk to Steward",
    icon: path.join(__dirname, "build", "icon.png"), backgroundColor: "#0f1720",
    webPreferences: { partition: "persist:steward", preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: false },
  });
  talk.loadFile(path.join(__dirname, "talk.html"));
  talk.on("close", (e) => { if (!quitting) { e.preventDefault(); talk.hide(); } });
}

function toggleTalk() {
  if (!talk) createTalk();
  if (talk.isVisible() && talk.isFocused()) { talk.hide(); return; }
  talk.show(); talk.focus();
  talk.webContents.send("talk:open");
}
function showMain() { if (!win) createMain(); win.show(); win.focus(); }

// ---------- the sign-in the website already holds ----------
async function token() {
  try { if (!win) return ""; const t = await win.webContents.executeJavaScript('localStorage.getItem("as_token")||""', true); return String(t || "").replace(/^"|"$/g, ""); }
  catch { return ""; }
}

// ---------- calls the Talk panel makes (from the app, not the page, so nothing is blocked) ----------
async function postJSON(url, body, timeout = 60000) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  return r.json();
}
ipcMain.handle("steward:settings", () => loadSettings());
ipcMain.handle("steward:saveSettings", (_e, s) => { const cur = { ...loadSettings(), ...s }; saveSettings(cur); return cur; });
ipcMain.handle("steward:signedIn", async () => !!(await token()));
ipcMain.handle("steward:openMain", () => { showMain(); return true; });

// Listening: NVIDIA speech (Riva/NIM) when set up, otherwise the Steward voice account.
ipcMain.handle("steward:transcribe", async (_e, wavB64, lang) => {
  const s = loadSettings();
  if (s.nimUrl) {
    try {
      const fd = new FormData();
      fd.append("language", lang || "en-US");
      fd.append("file", new Blob([Buffer.from(wavB64, "base64")], { type: "audio/wav" }), "speech.wav");
      const r = await fetch(s.nimUrl.replace(/\/$/, "") + "/v1/audio/transcriptions", { method: "POST", body: fd, signal: AbortSignal.timeout(30000) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true, text: String(d.text || "").trim(), via: "NVIDIA" };
      return { ok: false, error: "NVIDIA speech answered " + r.status };
    } catch (e) { return { ok: false, error: "Couldn't reach your NVIDIA speech server at " + s.nimUrl }; }
  }
  const t = await token();
  if (!t) return { ok: false, error: "signin" };
  try {
    const d = await postJSON(CONNECT, { stt: wavB64, sttType: "audio/wav", token: t, lang: (lang || "en").slice(0, 2) }, 45000);
    if (d.stt) return { ok: true, text: d.text || "", via: "cloud" };
    return { ok: false, error: d.error === "no-voice-account" ? "Listening needs a voice account: set up Voice (ElevenLabs) in Connectors, or add an NVIDIA speech server in Settings." : "Couldn't make out the recording." };
  } catch { return { ok: false, error: "Couldn't reach Steward to listen." }; }
});

// Asking: streamed, with his live activity passed along to the panel.
ipcMain.handle("steward:ask", async (e, q, chat) => {
  const t = await token();
  if (!t) return { ok: false, error: "signin" };
  const send = (ev) => { try { e.sender.send("steward:event", ev); } catch {} };
  try {
    const r = await fetch(AGENT, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ q, token: t, chat: chat || "desktop", stream: true, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
    if (!r.ok || !r.body) return { ok: false, error: "Steward didn't answer (" + r.status + ")." };
    if ((r.headers.get("content-type") || "").includes("application/json")) { const d = await r.json(); if (d.auth === false) return { ok: false, error: "signin" }; return { ok: true, reply: d.reply || "" }; }
    const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "", full = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.t === "text") full += o.d;
        if (o.t === "reset") full = "";
        if (o.t === "done") { full = o.reply || full; send(o); return { ok: true, reply: full }; }
        send(o);
      }
    }
    return { ok: true, reply: full };
  } catch (err) { return { ok: false, error: "Lost the connection to Steward." }; }
});

// Speaking: NVIDIA speech (Riva/NIM) when set up, otherwise his own voice from the Steward voice account.
ipcMain.handle("steward:speak", async (_e, text) => {
  const s = loadSettings();
  const clean = String(text || "").replace(/\*\*|__|`|#+\s/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 1900);
  if (!clean.trim()) return { ok: false };
  if (s.nimUrl) {
    try {
      const fd = new FormData();
      fd.append("text", clean); fd.append("language", "en-US");
      if (s.nimVoice) fd.append("voice", s.nimVoice);
      fd.append("sample_rate_hz", "44100");
      const r = await fetch(s.nimUrl.replace(/\/$/, "") + "/v1/audio/synthesize", { method: "POST", body: fd, signal: AbortSignal.timeout(60000) });
      if (r.ok) return { ok: true, type: "audio/wav", audio: Buffer.from(await r.arrayBuffer()).toString("base64") };
    } catch {}
  }
  const t = await token(); if (!t) return { ok: false };
  try { const d = await postJSON(CONNECT, { tts: clean, token: t }, 45000); return d.audio ? { ok: true, type: "audio/mpeg", audio: d.audio } : { ok: false }; }
  catch { return { ok: false }; }
});

// Test an NVIDIA speech server and list its voices.
ipcMain.handle("steward:nimCheck", async (_e, url) => {
  const base = String(url || "").replace(/\/$/, "");
  try {
    const h = await fetch(base + "/v1/health/ready", { signal: AbortSignal.timeout(6000) });
    let voices = [];
    try { const v = await fetch(base + "/v1/audio/list_voices", { signal: AbortSignal.timeout(6000) }); if (v.ok) { const d = await v.json(); voices = Object.values(d || {}).flatMap((x) => (x && x.voices) || []).slice(0, 80); } } catch {}
    return { ok: h.ok, status: h.status, voices };
  } catch { return { ok: false, error: "No answer from " + base }; }
});

// ---------- his messages as desktop notifications ----------
async function pollInbox() {
  const s = loadSettings(); if (!s.notify) return;
  const t = await token(); if (!t) return;
  try {
    const d = await postJSON(AGENT, { inbox: true, token: t }, 20000);
    for (const n of (d.notes || [])) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (pollInbox.first) continue;   // what was already waiting at start-up shows in the app, not as a burst of pop-ups
      const body = String(n.text || "").replace(/\*\*/g, "").slice(0, 240);
      const note = new Notification({ title: "Steward", body, icon: path.join(__dirname, "build", "icon.png") });
      note.on("click", showMain); note.show();
    }
  } catch {}
  pollInbox.first = false;
}
pollInbox.first = true;

// ---------- start ----------
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on("second-instance", showMain);
  app.whenReady().then(() => {
    // The microphone, only for Steward's own pages.
    const ses = session.fromPartition("persist:steward");
    ses.setPermissionRequestHandler((wc, perm, cb) => {
      const u = wc.getURL();
      cb((perm === "media" || perm === "notifications" || perm === "clipboard-sanitized-write") && (u.startsWith(SITE) || u.startsWith("file://")));
    });
    createMain();
    createTalk();
    const img = nativeImage.createFromPath(path.join(__dirname, "build", "tray.png"));
    if (process.platform === "darwin") img.setTemplateImage(false);
    tray = new Tray(img.resize({ width: 18, height: 18 }));
    tray.setToolTip("Steward");
    const menu = () => Menu.buildFromTemplate([
      { label: "Open Steward", click: showMain },
      { label: "Talk to Steward", accelerator: HOTKEY, click: toggleTalk },
      { type: "separator" },
      { label: "Start when I log in", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
      { label: "Desktop notifications", type: "checkbox", checked: loadSettings().notify, click: (i) => saveSettings({ ...loadSettings(), notify: i.checked }) },
      { type: "separator" },
      { label: "Quit Steward", click: () => { quitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu());
    tray.on("click", toggleTalk);
    globalShortcut.register(HOTKEY, toggleTalk);
    setInterval(pollInbox, 60000); setTimeout(pollInbox, 8000);
    if (process.platform === "darwin") app.dock.setMenu(Menu.buildFromTemplate([{ label: "Talk to Steward", click: toggleTalk }]));
  });
  app.on("activate", showMain);
  app.on("before-quit", () => { quitting = true; });
  app.on("will-quit", () => globalShortcut.unregisterAll());
}
