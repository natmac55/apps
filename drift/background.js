/**
 * Drift background — keep-alive messaging + settings seed.
 * Works as Chrome service worker and Firefox background script.
 */
import { DEFAULT_SETTINGS, STORAGE_KEY } from "./shared/defaults.js";

const api = globalThis.browser || globalThis.chrome;

async function ensureDefaults() {
  const data = await api.storage.local.get(STORAGE_KEY);
  if (!data[STORAGE_KEY]) {
    await api.storage.local.set({ [STORAGE_KEY]: { ...DEFAULT_SETTINGS } });
  }
}

api.runtime.onInstalled.addListener(() => {
  ensureDefaults().catch((err) => console.error("[Drift] seed failed", err));
});

ensureDefaults().catch(() => {});

// Relay optional; content scripts talk to popup directly when open.
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "drift-ping") {
    sendResponse({ ok: true, from: "background" });
    return true;
  }
  // Forward stats from content → any open extension pages listen via ports if needed
  if (message?.type === "drift-stats" && sender.tab) {
    return false;
  }
  return false;
});
