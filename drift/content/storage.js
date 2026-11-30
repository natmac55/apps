import {
  ALLOWLIST_STORAGE_KEY,
  DEFAULT_SETTINGS,
  EMPTY_ALLOWLIST,
  STORAGE_KEY,
  normalizeAllowlist,
} from "../shared/defaults.js";

function api() {
  return globalThis.browser?.storage?.local
    ? globalThis.browser
    : globalThis.chrome;
}

export async function loadSettings() {
  const b = api();
  if (!b?.storage?.local) return { ...DEFAULT_SETTINGS };
  const data = await b.storage.local.get(STORAGE_KEY);
  return { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEY] || {}) };
}

export async function saveSettings(partial) {
  const b = api();
  const current = await loadSettings();
  const next = { ...current, ...partial };
  if (b?.storage?.local) {
    await b.storage.local.set({ [STORAGE_KEY]: next });
  }
  return next;
}

export function onSettingsChanged(callback) {
  const b = api();
  if (!b?.storage?.onChanged) return () => {};
  const listener = (changes, area) => {
    if (area !== "local" || !changes[STORAGE_KEY]) return;
    callback({ ...DEFAULT_SETTINGS, ...(changes[STORAGE_KEY].newValue || {}) });
  };
  b.storage.onChanged.addListener(listener);
  return () => b.storage.onChanged.removeListener(listener);
}

export async function loadAllowlist() {
  const b = api();
  if (!b?.storage?.local) return { ...EMPTY_ALLOWLIST, channels: [] };
  const data = await b.storage.local.get(ALLOWLIST_STORAGE_KEY);
  const raw = data[ALLOWLIST_STORAGE_KEY] || {};
  return {
    channels: normalizeAllowlist(raw.channels || []),
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : null,
  };
}

/**
 * @param {Iterable<string>} names
 */
export async function saveAllowlist(names) {
  const b = api();
  const next = {
    channels: normalizeAllowlist(names),
    updatedAt: Date.now(),
  };
  if (b?.storage?.local) {
    await b.storage.local.set({ [ALLOWLIST_STORAGE_KEY]: next });
  }
  return next;
}

export function onAllowlistChanged(callback) {
  const b = api();
  if (!b?.storage?.onChanged) return () => {};
  const listener = (changes, area) => {
    if (area !== "local" || !changes[ALLOWLIST_STORAGE_KEY]) return;
    const raw = changes[ALLOWLIST_STORAGE_KEY].newValue || {};
    callback({
      channels: normalizeAllowlist(raw.channels || []),
      updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : null,
    });
  };
  b.storage.onChanged.addListener(listener);
  return () => b.storage.onChanged.removeListener(listener);
}
