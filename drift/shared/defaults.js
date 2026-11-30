/** Default Drift settings — mirrored in popup + content. */
export const STORAGE_KEY = "driftSettings";

/** Scraped Subscriptions allowlist (channel names/handles). */
export const ALLOWLIST_STORAGE_KEY = "driftSubAllowlist";

export const DEFAULT_SETTINGS = {
  enabled: true,
  hideShorts: true,
  hidePromoted: true,
  hideClutterShelves: true,
  /** Stronger Home-only shelf cleanup (separate from clutter shelves). */
  hideStrongHomeCleanup: true,
  /** Hide YouTube Playables / Instant games shelves (any page). */
  hidePlayables: true,
  /** On Subscriptions feed only: hide clear non-sub interlopes when detectable. */
  hideNonSubs: true,
  /**
   * Home: hide cards from channels not in the scraped Subscriptions allowlist.
   * Independent of hideNonSubs. Requires a non-empty allowlist for channel matching;
   * Subscribe-CTA cards are still hidden when the allowlist is empty.
   */
  hideHomeNonSubs: true,
  hideBlockedChannels: true,
  hidePhrases: true,
  blockedChannels: "",
  phrases: "",
};

export const EMPTY_ALLOWLIST = {
  channels: /** @type {string[]} */ ([]),
  updatedAt: /** @type {number|null} */ (null),
};

/** Shelf / chip labels treated as clutter when hideClutterShelves is on. */
export const CLUTTER_SHELF_PHRASES = [
  "breaking news",
  "mixed for you",
  "people also watched",
  "people also search for",
  "shorts remixing this video",
  "from related searches",
  "latest youtube news",
  "youtube playables",
  "instant games, no downloads",
  "instant games",
];

/**
 * Extra Home shelves hidden when hideStrongHomeCleanup is on.
 * Kept separate from CLUTTER_SHELF_PHRASES so the two toggles stay independent.
 */
export const STRONG_HOME_SHELF_PHRASES = [
  "because you watched",
  "recommended",
  "recommended for you",
  "for you",
  "explore",
  "news",
  "top news",
  "shopping",
  "products for you",
  "popular near you",
  "from youtube",
  "trending",
  "continue watching",
  "watch again",
  "previously watched",
  "new to you",
  "suggested videos",
  "channels you might like",
  "latest from",
  "youtube playables",
  "instant games, no downloads",
  "instant games",
];

/**
 * Phrases for the dedicated Hide Playables toggle.
 * Also mirrored into clutter / strong-home lists so those toggles catch them too.
 */
export const PLAYABLES_SHELF_PHRASES = [
  "youtube playables",
  "instant games, no downloads",
  "instant games",
  "playables",
];

/** Path prefixes treated as the Subscriptions feed (and related sub views). */
export const SUBSCRIPTIONS_PATH_PREFIXES = [
  "/feed/subscriptions",
];

/**
 * Pages where Drift may scrape subscribed channel names into the allowlist.
 * `/feed/channels` is YouTube’s full “All subscriptions” channel list.
 */
export const ALLOWLIST_SCRAPE_PATH_PREFIXES = [
  "/feed/subscriptions",
  "/feed/channels",
];

/** Path patterns treated as YouTube Home (and related discovery surfaces). */
export const HOME_PATH_PATTERNS = [
  /^\/$/,
  /^\/\?/,
  /^\/feed\/whats-hot/,
  /^\/feed\/trending/,
  /^\/feed\/explore/,
  /^\/feed\/storefront/,
];

/**
 * Markers that strongly suggest a card is not from a subscribed channel.
 * Used only when hideNonSubs is on and the page is a subscriptions view.
 * Prefer precision: uncertain cards stay visible.
 */
export const NON_SUB_MARKERS = [
  "recommended",
  "for you",
  "suggested",
  "based on your activity",
  "you might like",
  "popular uploads",
];

export function parseLineList(text) {
  if (!text || typeof text !== "string") return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

export function normalizeMatchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {string} pathname
 * @returns {boolean}
 */
export function isSubscriptionsPath(pathname) {
  const path = (String(pathname || "").toLowerCase().split("?")[0] || "/");
  return SUBSCRIPTIONS_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

/**
 * @param {string} pathname
 * @returns {boolean}
 */
export function isAllowlistScrapePath(pathname) {
  const path = (String(pathname || "").toLowerCase().split("?")[0] || "/");
  return ALLOWLIST_SCRAPE_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

/**
 * @param {string} pathname
 * @returns {boolean}
 */
export function isHomePath(pathname) {
  const path = String(pathname || "") || "/";
  // Strip query for pattern checks that use ^/$
  const bare = path.split("?")[0] || "/";
  if (bare === "/" || bare === "") return true;
  return HOME_PATH_PATTERNS.some((re) => re.test(path) || re.test(bare));
}

/**
 * Case-insensitive membership check for a scraped allowlist.
 * Exact match preferred; substring only when both sides are ≥ 3 chars.
 * @param {string} channel
 * @param {string[]} allowlist
 * @returns {boolean}
 */
export function channelKey(value) {
  return normalizeMatchText(value).replace(/^@+/, "");
}

export function channelInAllowlist(channel, allowlist) {
  const c = channelKey(channel);
  if (!c || !Array.isArray(allowlist) || allowlist.length === 0) return false;
  for (const raw of allowlist) {
    const name = channelKey(raw);
    if (!name) continue;
    if (c === name) return true;
    // Substring only for longer names — avoids "dan" keeping "SciManDan"
    if (c.length >= 5 && name.length >= 5) {
      if (c.includes(name) || name.includes(c)) return true;
    }
  }
  return false;
}

/**
 * Normalize + dedupe channel names for storage.
 * Collapses "Northernlion" and "@Northernlion" to one entry (prefers display name).
 * @param {Iterable<string>} names
 * @returns {string[]}
 */
export function normalizeAllowlist(names) {
  /** @type {Map<string, string>} */
  const byKey = new Map();
  for (const raw of names || []) {
    const n = String(raw || "").replace(/\s+/g, " ").trim();
    if (!n || n.length < 2) continue;
    const key = channelKey(n);
    if (!key || key.length < 2) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, n);
      continue;
    }
    const prevHandle = prev.startsWith("@");
    const nextHandle = n.startsWith("@");
    if (prevHandle && !nextHandle) byKey.set(key, n);
    else if (prevHandle === nextHandle && n.length > prev.length) byKey.set(key, n);
  }
  return [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}
