import {
  ALLOWLIST_STORAGE_KEY,
  DEFAULT_SETTINGS,
  EMPTY_ALLOWLIST,
  STORAGE_KEY,
  normalizeAllowlist,
} from "../shared/defaults.js";

const api = globalThis.browser || globalThis.chrome;
const hasExtensionStorage = Boolean(api?.storage?.local);

const BOOL_IDS = [
  "enabled",
  "hideShorts",
  "hidePromoted",
  "hideClutterShelves",
  "hidePlayables",
  "hideStrongHomeCleanup",
  "hideNonSubs",
  "hideHomeNonSubs",
  "hideBlockedChannels",
  "hidePhrases",
];

const TEXT_IDS = ["blockedChannels", "phrases"];

function $(id) {
  return document.getElementById(id);
}

function showStatsState(state) {
  for (const id of ["stats-loading", "stats-value", "stats-empty", "stats-error"]) {
    $(id).classList.toggle("hidden", id !== `stats-${state}`);
  }
}

/** In-memory fallback when opened as a static page (demo / screenshot). */
let memorySettings = {
  ...DEFAULT_SETTINGS,
  blockedChannels: "Clickbait Daily\nNoiseTube",
  phrases: "crypto",
};

let memoryAllowlist = {
  ...EMPTY_ALLOWLIST,
  channels: ["Tech Kitchen"],
  updatedAt: Date.now(),
};

async function loadSettings() {
  if (!hasExtensionStorage) return { ...memorySettings };
  const data = await api.storage.local.get(STORAGE_KEY);
  return { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEY] || {}) };
}

async function loadAllowlist() {
  if (!hasExtensionStorage) {
    return {
      channels: normalizeAllowlist(memoryAllowlist.channels),
      updatedAt: memoryAllowlist.updatedAt,
    };
  }
  const data = await api.storage.local.get(ALLOWLIST_STORAGE_KEY);
  const raw = data[ALLOWLIST_STORAGE_KEY] || {};
  return {
    channels: normalizeAllowlist(raw.channels || []),
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : null,
  };
}

async function persist(partial) {
  const current = await loadSettings();
  const next = { ...current, ...partial };
  memorySettings = next;
  if (hasExtensionStorage) {
    await api.storage.local.set({ [STORAGE_KEY]: next });
  }
  return next;
}

function formatUpdatedAt(ts) {
  if (!ts) return "";
  try {
    return ` · updated ${new Date(ts).toLocaleString()}`;
  } catch {
    return "";
  }
}

function renderAllowlist(meta, { onSubscriptions = false, statusText = "" } = {}) {
  const count = meta?.channels?.length || 0;
  $("allowlist-count").textContent = String(count);
  $("allowlist-updated").textContent = formatUpdatedAt(meta?.updatedAt);
  const hint = $("allowlist-hint");
  if (count === 0) {
    hint.textContent =
      "Open All subscriptions (/feed/channels), scroll, then Refresh. Until then, Home only hides cards with a clear Subscribe button.";
  } else {
    hint.textContent =
      "Refresh on /feed/channels replaces the allowlist with only those channel rows (sidebar links are ignored).";
  }
  const btn = $("refresh-allowlist");
  btn.disabled = !onSubscriptions;
  btn.title = onSubscriptions
    ? "Scrape visible subscribed channels from this tab"
    : "Open /feed/channels (All subscriptions), then click Refresh";
  const status = $("allowlist-status");
  if (statusText) {
    status.textContent = statusText;
    status.classList.remove("hidden");
  } else {
    status.textContent = "";
    status.classList.add("hidden");
  }
}

function applyToForm(settings) {
  for (const id of BOOL_IDS) {
    const el = $(id);
    if (el) el.checked = Boolean(settings[id]);
  }
  for (const id of TEXT_IDS) {
    const el = $(id);
    if (el) el.value = settings[id] || "";
  }
  const masterLabel = document.querySelector(".switch-label");
  if (masterLabel) masterLabel.textContent = settings.enabled ? "On" : "Off";
}

async function readActiveYoutubeTab() {
  if (!api?.tabs?.query) return null;
  const tabs = await api.tabs.query({ active: true, currentWindow: true });
  const tab = tabs?.[0];
  if (!tab?.id || !tab.url) return null;
  if (!/https?:\/\/(www\.|m\.)?youtube\.com\//i.test(tab.url)) return null;
  return tab;
}

function send(tabId, message) {
  return new Promise((resolve) => {
    try {
      api.tabs.sendMessage(tabId, message, (response) => {
        const err = api.runtime.lastError;
        if (err) resolve(null);
        else resolve(response || null);
      });
    } catch {
      resolve(null);
    }
  });
}

async function refreshStats() {
  showStatsState("loading");
  const allowlist = await loadAllowlist();

  if (!hasExtensionStorage) {
    // Static demo preview of the live counter
    $("hidden-count").textContent = "6";
    $("total-count").textContent = "8";
    showStatsState("value");
    renderAllowlist(allowlist, {
      onSubscriptions: false,
      statusText: "Demo preview — load as extension for live scrape.",
    });
    return;
  }

  const tab = await readActiveYoutubeTab();
  if (!tab) {
    showStatsState("empty");
    renderAllowlist(allowlist, { onSubscriptions: false });
    return;
  }

  const res = await send(tab.id, { type: "drift-get-stats" });
  if (!res || typeof res.hidden !== "number") {
    showStatsState("error");
    renderAllowlist(allowlist, {
      onSubscriptions: /\/feed\/(subscriptions|channels)/i.test(tab.url || ""),
    });
    return;
  }

  $("hidden-count").textContent = String(res.hidden);
  $("total-count").textContent = String(res.total);
  showStatsState("value");

  // Prefer storage for channel list; content may race right after a scrape
  const stored = await loadAllowlist();
  renderAllowlist(
    {
      channels: stored.channels,
      updatedAt:
        stored.updatedAt ??
        (typeof res.allowlistUpdatedAt === "number"
          ? res.allowlistUpdatedAt
          : allowlist.updatedAt),
    },
    { onSubscriptions: Boolean(res.onSubscriptions) }
  );
}

function wireForm() {
  for (const id of BOOL_IDS) {
    $(id).addEventListener("change", async (e) => {
      const checked = e.target.checked;
      await persist({ [id]: checked });
      if (id === "enabled") {
        document.querySelector(".switch-label").textContent = checked ? "On" : "Off";
      }
      await refreshStats();
    });
  }

  let textTimer = null;
  for (const id of TEXT_IDS) {
    $(id).addEventListener("input", (e) => {
      const value = e.target.value;
      if (textTimer) clearTimeout(textTimer);
      textTimer = setTimeout(async () => {
        await persist({ [id]: value });
        await refreshStats();
      }, 350);
    });
  }

  $("refresh-allowlist").addEventListener("click", async () => {
    const tab = await readActiveYoutubeTab();
    if (!tab) {
      renderAllowlist(await loadAllowlist(), {
        statusText: "Open a YouTube Subscriptions tab first.",
      });
      return;
    }
    $("refresh-allowlist").disabled = true;
    const res = await send(tab.id, { type: "drift-refresh-allowlist" });
    const allowlist = await loadAllowlist();
    if (!res) {
      renderAllowlist(allowlist, {
        onSubscriptions: /\/feed\/(subscriptions|channels)/i.test(tab.url || ""),
        statusText: "Couldn’t reach the page. Refresh YouTube and try again.",
      });
      await refreshStats();
      return;
    }
    if (!res.ok) {
      const msg =
        res.reason === "not-subscriptions"
          ? "Open All subscriptions (/feed/channels), then refresh."
          : res.reason === "empty-scrape"
            ? "No channels found yet — scroll the channel list and try again."
            : `Refresh failed (${res.reason || "unknown"}).`;
      renderAllowlist(allowlist, {
        onSubscriptions: Boolean(res.onSubscriptions),
        statusText: msg,
      });
      await refreshStats();
      return;
    }
    renderAllowlist(
      {
        channels: res.allowlist?.channels || allowlist.channels,
        updatedAt: res.allowlistUpdatedAt ?? allowlist.updatedAt,
      },
      {
        onSubscriptions: true,
        statusText: `Saved ${res.allowlistCount ?? res.allowlist?.channels?.length ?? 0} channels.`,
      }
    );
    await refreshStats();
  });
}

async function init() {
  showStatsState("loading");
  const settings = await loadSettings();
  applyToForm(settings);
  renderAllowlist(await loadAllowlist());
  wireForm();
  await refreshStats();
  setInterval(refreshStats, 1500);
}

init().catch((err) => {
  console.error("[Drift popup]", err);
  showStatsState("error");
});
