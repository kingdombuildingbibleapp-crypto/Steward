// The Talk panel's only doorway to the app: a few named calls, nothing else.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("steward", {
  settings: () => ipcRenderer.invoke("steward:settings"),
  saveSettings: (s) => ipcRenderer.invoke("steward:saveSettings", s),
  signedIn: () => ipcRenderer.invoke("steward:signedIn"),
  openMain: () => ipcRenderer.invoke("steward:openMain"),
  transcribe: (wavB64, lang) => ipcRenderer.invoke("steward:transcribe", wavB64, lang),
  ask: (q, chat) => ipcRenderer.invoke("steward:ask", q, chat),
  speak: (text) => ipcRenderer.invoke("steward:speak", text),
  nimCheck: (url) => ipcRenderer.invoke("steward:nimCheck", url),
  onEvent: (fn) => ipcRenderer.on("steward:event", (_e, ev) => fn(ev)),
  onOpen: (fn) => ipcRenderer.on("talk:open", () => fn()),
});
