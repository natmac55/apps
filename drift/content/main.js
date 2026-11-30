import { matchHideReason } from "./rules.js";
import {
  loadAllowlist,
  loadSettings,
  onAllowlistChanged,
  onSettingsChanged,
  saveAllowlist,
} from "./storage.js";
import {
  DEFAULT_SETTINGS,
  NON_SUB_MARKERS,
  EMPTY_ALLOWLIST,
  isAllowlistScrapePath,
  isSubscriptionsPath,
  normalizeMatchText,
} from "../shared/defaults.js";

const HIDDEN_ATTR = "data-drift-hidden";
const REASON_ATTR = "data-drift-reason";
const SCAN_DEBOUNCE_MS = 120;
const ALLOWLIST_SCRAPE_DEBOUNCE_MS = 600;

/** @type {typeof DEFAULT_SETTINGS} */
let settings = { ...DEFAULT_SETTINGS };
/** @type {{ channels: string[], updatedAt: number|null }} */
let allowlist = { ...EMPTY_ALLOWLIST, channels: [] };
let totalCards = 0;
let hiddenCards = 0;
/** @type {ReturnType<typeof setTimeout>|null} */
let scanTimer = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let allowlistTimer = null;
/** @type {MutationObserver|null} */
let observer = null;

function runtimeApi() {
  return globalThis.browser || globalThis.chrome;
}

function textOf(el) {
  return (el?.textContent || "").replace(/\s+/g, " ").trim();
}

function handleFromHref(href) {
  if (!href) return "";
  try {
    const url = href.startsWith("http")
      ? new URL(href)
      : new URL(href, "https://www.youtube.com");
    const path = url.pathname || "";
    const at = path.match(/^\/@([^/]+)/);
    if (at) return decodeURIComponent(at[1]);
    const custom = path.match(/^\/c\/([^/]+)/);
    if (custom) return decodeURIComponent(custom[1]);
    const user = path.match(/^\/user\/([^/]+)/);
    if (user) return decodeURIComponent(user[1]);
  } catch {
    /* ignore bad hrefs */
  }
  return "";
}

function pushChannelParts(set, label) {
  const text = String(label || "").replace(/\s+/g, " ").trim();
  if (!text || text.length < 2 || text.length > 120) return;
  // Collab lines: "Ada · Grace", "Ada & Grace", "Ada and Grace"
  const parts = text
    .split(/\s*(?:·|•|\||&|,|\band\b)\s+/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2 && part.length <= 80);
  if (parts.length > 1) {
    for (const part of parts) set.add(part);
    return;
  }
  set.add(text);
}

/**
 * All creators on a card (collabs often expose several /@ links).
 * @returns {string[]}
 */
function extractChannelNames(el) {
  const found = new Set();
  const selectors = [
    "#channel-name a",
    "#channel-name yt-formatted-string",
    "ytd-channel-name #text",
    "ytd-channel-name a",
    "yt-formatted-string.ytd-channel-name",
    ".yt-lockup-metadata-view-model__metadata a[href*='/@']",
    ".yt-lockup-metadata-view-model__metadata a[href*='/channel/']",
    ".yt-lockup-metadata-view-model__metadata a[href*='/c/']",
    "yt-content-metadata-view-model a[href*='/@']",
    "yt-content-metadata-view-model a[href*='/channel/']",
    "a.yt-core-attributed-string__link[href*='/@']",
    "yt-formatted-string a[href*='/@']",
  ];
  for (const sel of selectors) {
    el.querySelectorAll?.(sel)?.forEach((node) => {
      if (node.id === "video-title" || node.id === "video-title-link") return;
      pushChannelParts(found, textOf(node));
    });
  }
  for (const anchor of el.querySelectorAll(
    "a[href*='/@'], a[href*='/channel/'], a[href*='/c/'], a[href*='/user/']"
  )) {
    const href = anchor.getAttribute("href") || "";
    if (/\/(watch|shorts|playlist|results)/i.test(href)) continue;
    if (
      anchor.id === "video-title" ||
      anchor.id === "video-title-link" ||
      anchor.id === "thumbnail"
    ) {
      continue;
    }
    const label = textOf(anchor);
    if (label && label.length >= 2 && label.length <= 80) pushChannelParts(found, label);
    const handle = handleFromHref(href);
    if (handle) found.add(`@${handle.replace(/^@/, "")}`);
  }
  return [...found];
}

function rememberChannel(names, label, href) {
  const text = String(label || "").replace(/\s+/g, " ").trim();
  if (text && text.length >= 2 && text.length <= 80) names.add(text);
  const handle = handleFromHref(href);
  if (handle) names.add(`@${handle.replace(/^@/, "")}`);
}

function closestCard(node) {
  if (!(node instanceof Element)) return null;
  return node.closest(
    [
      "ytd-rich-item-renderer",
      "ytd-video-renderer",
      "ytd-grid-video-renderer",
      "ytd-compact-video-renderer",
      "ytd-reel-item-renderer",
      "ytd-rich-section-renderer",
      "ytd-reel-shelf-renderer",
      "ytd-shelf-renderer",
      "ytd-item-section-renderer",
      "ytm-rich-item-renderer",
      "ytm-video-with-context-renderer",
      "ytm-reel-item-renderer",
      "ytm-reel-shelf-renderer",
    ].join(",")
  );
}

function isShelfElement(el) {
  if (!el) return false;
  const tag = el.tagName?.toLowerCase() || "";
  return (
    tag.includes("shelf") ||
    tag.includes("rich-section") ||
    tag.includes("item-section")
  );
}

function extractShelfTitle(el) {
  const titleEl =
    el.querySelector("#title, #title-text, .title, h2, span#title-text a, yt-formatted-string#title") ||
    el.querySelector("[id*='title']");
  return textOf(titleEl);
}

/**
 * True only when a clear Subscribe CTA is present (not "Subscribed").
 * Precision-first: ambiguous buttons are ignored.
 */
function detectSubscribeCta(el) {
  const buttons = el.querySelectorAll(
    "button, yt-button-shape button, ytd-subscribe-button-renderer, tp-yt-paper-button, a"
  );
  for (const btn of buttons) {
    const label = normalizeMatchText(
      btn.getAttribute("aria-label") || textOf(btn)
    );
    if (!label) continue;
    // Exact-ish Subscribe — not Subscribed / Unsubscribe / Subscriptions
    if (
      /^(subscribe|subscribe to)/.test(label) ||
      label === "subscribe" ||
      /\bsubscribe to\b/.test(label)
    ) {
      if (/\bsubscribed\b/.test(label) || /\bunsubscribe\b/.test(label)) {
        continue;
      }
    }
    // Button whose visible text is exactly "Subscribe"
    const visible = normalizeMatchText(textOf(btn));
    if (visible === "subscribe") return true;
  }

  // ytd-subscribe-button-renderer without subscribed state
  const subRenderer = el.querySelector("ytd-subscribe-button-renderer");
  if (subRenderer) {
    const subscribed =
      subRenderer.hasAttribute("subscribed") ||
      subRenderer.getAttribute("is-subscribed") === "" ||
      subRenderer.querySelector("[subscribed]");
    const label = normalizeMatchText(textOf(subRenderer));
    if (!subscribed && (label === "subscribe" || /^subscribe\b/.test(label))) {
      return true;
    }
  }

  return false;
}

/**
 * Detect Recommended / For you interlopes from nearby labels on the card.
 * Returns matched marker text or "".
 */
function detectNonSubMarker(el, shelfTitle) {
  const chunks = [
    shelfTitle,
    textOf(el.querySelector("#title, #title-text, .badge, ytd-badge-supported-renderer")),
    el.getAttribute("aria-label") || "",
  ];

  // Common YouTube interlope headers / chips near items
  el.querySelectorAll?.(
    "span, yt-formatted-string, #dismissible #title, .ytChipShapeText, [id='title-text']"
  )?.forEach((node) => {
    const t = textOf(node);
    if (t && t.length < 80) chunks.push(t);
  });

  const hay = normalizeMatchText(chunks.filter(Boolean).join(" · "));
  for (const marker of NON_SUB_MARKERS) {
    if (hay.includes(marker)) return marker;
  }
  return "";
}

function extractCardInfo(el) {
  const isShelf = isShelfElement(el);
  const shelfTitle = isShelf ? extractShelfTitle(el) : "";
  const pathname = location.pathname || "/";

  // Nested Shorts shelves
  if (
    el.querySelector("ytd-reel-shelf-renderer, ytm-reel-shelf-renderer, ytd-rich-shelf-renderer[is-shorts]") ||
    el.hasAttribute("is-shorts") ||
    el.getAttribute("is-shorts") === ""
  ) {
    return {
      title: shelfTitle || "Shorts",
      channel: "",
      channels: [],
      shelfTitle: shelfTitle || "Shorts",
      isShelf: true,
      isShort: true,
      isPromoted: false,
      badgeText: "Shorts",
      ariaLabel: el.getAttribute("aria-label") || "",
      pathname,
      hasSubscribeCta: false,
      isNonSubInterlope: false,
      nonSubMarkerText: "",
    };
  }

  const titleEl =
    el.querySelector("#video-title") ||
    el.querySelector("a#video-title-link") ||
    el.querySelector("h3 a, h3 span, .yt-lockup-metadata-view-model__title") ||
    el.querySelector("[id='video-title']");
  const badgeEl =
    el.querySelector(
      ".badge-style-type-ad, .yt-badge, ytd-badge-supported-renderer, .badge, [aria-label*='Sponsored' i], [aria-label*='Promoted' i]"
    ) || el.querySelector("p.ytd-badge-supported-renderer");

  const title = textOf(titleEl) || textOf(el.querySelector("a[title]")) || el.querySelector("a[title]")?.getAttribute("title") || "";
  const channels = extractChannelNames(el);
  const channel = channels[0] || "";
  const badgeText = textOf(badgeEl);
  const ariaLabel = el.getAttribute("aria-label") || titleEl?.getAttribute("aria-label") || "";

  const href =
    titleEl?.getAttribute("href") ||
    el.querySelector("a#thumbnail, a.yt-simple-endpoint")?.getAttribute("href") ||
    "";
  const isShort =
    /\/shorts\//i.test(href) ||
    el.tagName?.toLowerCase().includes("reel") ||
    /\bshorts?\b/i.test(badgeText);

  const isPromoted =
    /\b(sponsored|promoted)\b/i.test(badgeText) ||
    /\b(sponsored|promoted)\b/i.test(ariaLabel) ||
    !!el.querySelector(
      ".badge-style-type-ad, [aria-label*='Sponsored' i], [aria-label*='Promoted' i]"
    );

  // Parent shelf title for items inside a section
  let parentShelf = "";
  const parentSection = el.closest(
    "ytd-rich-section-renderer, ytd-shelf-renderer, ytd-item-section-renderer, ytd-reel-shelf-renderer"
  );
  if (parentSection && parentSection !== el) {
    parentShelf = extractShelfTitle(parentSection);
  }

  const effectiveShelf = shelfTitle || parentShelf;
  const hasSubscribeCta = detectSubscribeCta(el);
  const nonSubMarkerText = detectNonSubMarker(el, effectiveShelf);

  return {
    title,
    channel,
    channels,
    ariaLabel,
    badgeText,
    isShort,
    isShelf,
    shelfTitle: effectiveShelf,
    isPromoted,
    pathname,
    hasSubscribeCta,
    isNonSubInterlope: Boolean(nonSubMarkerText),
    nonSubMarkerText,
  };
}

function setHidden(el, reason) {
  if (reason) {
    el.classList.add("drift-hidden");
    el.setAttribute(HIDDEN_ATTR, "1");
    el.setAttribute(REASON_ATTR, reason);
  } else {
    el.classList.remove("drift-hidden");
    el.removeAttribute(HIDDEN_ATTR);
    el.removeAttribute(REASON_ATTR);
  }
}

function collectCandidates(root = document) {
  const selectors = [
    "ytd-rich-item-renderer",
    "ytd-video-renderer",
    "ytd-grid-video-renderer",
    "ytd-compact-video-renderer",
    "ytd-reel-item-renderer",
    "ytd-rich-section-renderer",
    "ytd-reel-shelf-renderer",
    "ytd-shelf-renderer",
    "ytm-rich-item-renderer",
    "ytm-video-with-context-renderer",
    "ytm-reel-item-renderer",
    "ytm-reel-shelf-renderer",
  ];
  const set = new Set();
  for (const sel of selectors) {
    root.querySelectorAll?.(sel)?.forEach((el) => set.add(el));
  }
  return [...set];
}

function settingsForMatch() {
  return {
    ...settings,
    subscribedAllowlist: allowlist.channels,
  };
}

/**
 * Collect subscribed channel names for the allowlist.
 * Precision-first: never use the left guide (it mixes in non-subs).
 * - /feed/channels → only channel list rows
 * - /feed/subscriptions → only video cards without a Subscribe CTA
 */
function scrapeSubscribedChannels() {
  const names = new Set();
  const path = (location.pathname || "/").toLowerCase().split("?")[0] || "/";

  if (path === "/feed/channels" || path.startsWith("/feed/channels/")) {
    document
      .querySelectorAll?.(
        "ytd-channel-renderer, ytd-grid-channel-renderer, ytm-channel-renderer"
      )
      ?.forEach((card) => {
        // Skip recommendation-style rows that still show Subscribe
        if (detectSubscribeCta(card)) return;
        const anchor = card.querySelector(
          "a#main-link, a#channel-info, #channel-title a, ytd-channel-name a, a[href*='/@'], a[href*='/channel/'], a[href*='/c/'], a[href*='/user/']"
        );
        const href = anchor?.getAttribute?.("href") || "";
        const label =
          textOf(
            card.querySelector(
              "#channel-title yt-formatted-string, #channel-title, ytd-channel-name #text, #text.ytd-channel-name, #channel-info yt-formatted-string"
            )
          ) || textOf(anchor);
        if (!label || label.length < 2) return;
        rememberChannel(names, label, href);
      });
    return [...names];
  }

  if (path === "/feed/subscriptions" || path.startsWith("/feed/subscriptions/")) {
    for (const el of collectCandidates()) {
      if (isShelfElement(el)) continue;
      const info = extractCardInfo(el);
      if (!info.channel) continue;
      if (info.hasSubscribeCta || info.isNonSubInterlope) continue;
      const channelLink = el.querySelector(
        "a[href*='/@'], a[href*='/channel/'], a[href*='/c/'], a[href*='/user/']"
      );
      rememberChannel(
        names,
        info.channel,
        channelLink?.getAttribute("href") || ""
      );
    }
  }

  return [...names];
}

async function refreshAllowlistFromPage() {
  if (!isAllowlistScrapePath(location.pathname || "/")) {
    return {
      ok: false,
      reason: "not-subscriptions",
      allowlist,
    };
  }
  const names = scrapeSubscribedChannels();
  if (names.length === 0) {
    return {
      ok: false,
      reason: "empty-scrape",
      allowlist,
    };
  }
  allowlist = await saveAllowlist(names);
  return { ok: true, allowlist };
}

function scheduleAllowlistScrape() {
  if (!isAllowlistScrapePath(location.pathname || "/")) return;
  if (allowlistTimer) clearTimeout(allowlistTimer);
  allowlistTimer = setTimeout(() => {
    allowlistTimer = null;
    refreshAllowlistFromPage().catch((err) =>
      console.warn("[Drift] allowlist scrape failed", err)
    );
  }, ALLOWLIST_SCRAPE_DEBOUNCE_MS);
}

function scan() {
  const cards = collectCandidates();
  let hidden = 0;
  const matchSettings = settingsForMatch();
  for (const el of cards) {
    const info = extractCardInfo(el);
    const reason = matchHideReason(info, matchSettings);
    setHidden(el, reason);
    if (reason) hidden += 1;
  }
  totalCards = cards.length;
  hiddenCards = hidden;
  publishStats();
  scheduleAllowlistScrape();
}

function scheduleScan() {
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(() => {
    scanTimer = null;
    scan();
  }, SCAN_DEBOUNCE_MS);
}

function publishStats() {
  const api = runtimeApi();
  try {
    api?.runtime?.sendMessage?.(
      {
        type: "drift-stats",
        hidden: hiddenCards,
        total: totalCards,
        allowlistCount: allowlist.channels.length,
        allowlistUpdatedAt: allowlist.updatedAt,
      },
      () => {
        // ignore missing receiver
        void api?.runtime?.lastError;
      }
    );
  } catch {
    /* popup may be closed */
  }
}

function onMessage(message, _sender, sendResponse) {
  if (message?.type === "drift-get-stats") {
    sendResponse({
      hidden: hiddenCards,
      total: totalCards,
      allowlistCount: allowlist.channels.length,
      allowlistUpdatedAt: allowlist.updatedAt,
      onSubscriptions: isAllowlistScrapePath(location.pathname || "/"),
    });
    return true;
  }
  if (message?.type === "drift-rescan") {
    scan();
    sendResponse({
      hidden: hiddenCards,
      total: totalCards,
      allowlistCount: allowlist.channels.length,
    });
    return true;
  }
  if (message?.type === "drift-refresh-allowlist") {
    refreshAllowlistFromPage()
      .then((result) => {
        scan();
        sendResponse({
          ...result,
          hidden: hiddenCards,
          total: totalCards,
          allowlistCount: allowlist.channels.length,
          allowlistUpdatedAt: allowlist.updatedAt,
          onSubscriptions: isAllowlistScrapePath(location.pathname || "/"),
        });
      })
      .catch((err) => {
        sendResponse({ ok: false, reason: String(err) });
      });
    return true;
  }
  return false;
}

function startObserver() {
  if (observer) observer.disconnect();
  observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.addedNodes?.length) {
        scheduleScan();
        return;
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

async function init() {
  settings = await loadSettings();
  allowlist = await loadAllowlist();
  onSettingsChanged((next) => {
    settings = next;
    // Unhide everything then rescan so toggles restore cards
    document.querySelectorAll(`[${HIDDEN_ATTR}]`).forEach((el) => setHidden(el, null));
    scan();
  });
  onAllowlistChanged((next) => {
    allowlist = next;
    document.querySelectorAll(`[${HIDDEN_ATTR}]`).forEach((el) => setHidden(el, null));
    scan();
  });
  runtimeApi()?.runtime?.onMessage?.addListener(onMessage);
  startObserver();
  scan();
  // YouTube SPA navigations
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      scheduleScan();
      scheduleAllowlistScrape();
    }
  }, 800);
}

init().catch((err) => console.error("[Drift] init failed", err));

// Keep closestCard available for potential future click-to-block helpers.
void closestCard;
