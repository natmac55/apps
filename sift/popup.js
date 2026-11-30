import { normalizeSettings, normalizeKeywords, DEFAULT_SETTINGS } from "./src/rules.js";

const form = document.querySelector("form");
const keywords = document.querySelector('textarea[name="keywords"]');
const accounts = document.querySelector('textarea[name="accounts"]');
const count = document.querySelector(".count");
const storage = globalThis.chrome?.storage?.local;

function fill(settings) {
  const prefs = normalizeSettings(settings);
  for (const input of form.querySelectorAll('input[type="checkbox"]')) {
    input.checked = prefs[input.name] !== false;
  }
  keywords.value = prefs.keywords.join("\n");
  accounts.value = prefs.accounts.join("\n");
}

function read() {
  const settings = {
    keywords: normalizeKeywords(keywords.value),
    accounts: normalizeKeywords(accounts.value),
  };
  for (const input of form.querySelectorAll('input[type="checkbox"]')) settings[input.name] = input.checked;
  return normalizeSettings(settings);
}

function save() {
  const settings = read();
  storage?.set({ settings });
}

async function showCount() {
  const tabs = globalThis.chrome?.tabs;
  if (!tabs) {
    count.textContent = "Load Sift in Firefox, then open Facebook.";
    return;
  }
  const [tab] = await tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/([a-z0-9-]+\.)?facebook\.com\//.test(tab.url || "")) {
    count.textContent = "Open Facebook to hide posts.";
    return;
  }
  try {
    const response = await tabs.sendMessage(tab.id, { type: "sift-status" });
    const hidden = response?.hidden || 0;
    const checked = response?.checked || 0;
    count.textContent = checked
      ? `${hidden} of ${checked} posts hidden on this page.`
      : "Sift can't find the feed on this page yet. Scroll the feed, then reopen this panel.";
  } catch {
    count.textContent = "Refresh Facebook if this page was already open.";
  }
}

fill(DEFAULT_SETTINGS);
if (storage) {
  storage.get("settings", (stored) => fill(stored.settings || DEFAULT_SETTINGS));
}
form.addEventListener("change", save);
keywords.addEventListener("input", save);
accounts.addEventListener("input", save);
showCount();
