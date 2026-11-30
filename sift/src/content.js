import { hideReason, normalizeSettings, DEFAULT_SETTINGS } from "./rules.js";

let settings = DEFAULT_SETTINGS;
let checked = 0;

function feedUnits() {
  const feed = document.querySelector('[role="feed"]');
  if (feed) return [...feed.children];
  const main = document.querySelector('[role="main"]');
  if (!main) return [];
  return [...main.querySelectorAll('[aria-posinset], [data-pagelet^="FeedUnit"]')]
    .filter((unit) => !unit.parentElement?.closest('[aria-posinset], [data-pagelet^="FeedUnit"]'));
}

function conceal(unit, reason) {
  if (unit.hasAttribute("data-sift")) return;
  unit.setAttribute("data-sift", reason);
  unit.style.setProperty("display", "none", "important");
}

function revealAll() {
  for (const unit of document.querySelectorAll("[data-sift]")) {
    unit.style.removeProperty("display");
    unit.removeAttribute("data-sift");
  }
}

const CTA = /^(order now|shop now|play game|download|sign up|get offer|book now|apply now|watch more|send message|learn more|buy now|subscribe|install now|contact us)$/i;
const DOMAIN = /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\.[a-z]{2,})?$/i;

function hasAdMarker(unit) {
  if (unit.querySelector(
    'a[href*="/ads/about"], a[href*="/ads/library"], a[href*="/ad_center/"], a[href*="ad_id="], a[href*="l.facebook.com/l.php"]',
  )) return true;
  for (const node of unit.querySelectorAll("[aria-label]")) {
    const label = (node.getAttribute("aria-label") || "").trim();
    if (/^(ad|advertisement)$/i.test(label) || /sponsored|paid partnership|partner content/i.test(label)) return true;
  }
  // Ad cards usually show a domain strip + a commerce CTA
  const texts = [...unit.querySelectorAll("a, [role='button'], span, div")]
    .map((node) => (node.childElementCount === 0 ? node.textContent : directText(node)).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const hasCta = texts.some((text) => CTA.test(text));
  const hasDomain = texts.some((text) => DOMAIN.test(text) && !/facebook\.com/i.test(text));
  return hasCta && hasDomain;
}

function directText(node) {
  return [...node.childNodes]
    .filter((child) => child.nodeType === 3)
    .map((child) => child.textContent || "")
    .join("");
}

function letterGroupLabel(node) {
  if (node.childElementCount < 2 || node.childElementCount > 20) return "";
  const kids = [...node.children];
  if (!kids.every((child) => (child.textContent || "").replace(/\s+/g, "").length === 1)) return "";
  return kids.map((child) => (child.textContent || "").trim()).join("");
}

function shortLabelFromNode(node) {
  const direct = directText(node).replace(/\s+/g, " ").trim();
  if (direct && direct.length <= 40) return direct;
  if (node.childElementCount === 0) {
    const full = (node.textContent || "").replace(/\s+/g, " ").trim();
    if (full && full.length <= 40) return full;
  }
  // "Ad" next to an icon/svg: whole textContent is still short
  if (node.childElementCount > 0 && node.childElementCount <= 4) {
    const full = (node.textContent || "").replace(/\s+/g, " ").trim();
    if (full && full.length <= 20) return full;
  }
  return "";
}

function readPost(unit) {
  const labels = [];
  for (const node of unit.querySelectorAll("h2, h3, h4, span, a, [role='button'], div")) {
    const grouped = letterGroupLabel(node);
    if (grouped) labels.push(grouped);
    const aria = node.getAttribute("aria-label");
    if (aria) labels.push(aria);
    const short = shortLabelFromNode(node);
    if (short) labels.push(short);
    if (labels.length >= 160) break;
  }
  const alts = [...unit.querySelectorAll("img[alt]")].map((img) => img.alt).join("\n");
  return {
    labels,
    text: `${(unit.textContent || "").slice(0, 3000)}\n${alts.slice(0, 1500)}`,
    reel: Boolean(unit.querySelector('a[href*="/reel/"], a[href*="/reels/"]')),
    ad: hasAdMarker(unit),
  };
}

function scan() {
  const units = feedUnits();
  checked = 0;
  for (const unit of units) {
    if (unit.hasAttribute("data-sift")) {
      checked += 1;
      continue;
    }
    if (!(unit.textContent || "").trim()) continue;
    checked += 1;
    const reason = hideReason(readPost(unit), settings);
    if (reason) conceal(unit, reason);
  }
}

let queued = false;

function scheduleScan() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => scan(), { timeout: 800 });
    else scan();
  }, 500);
}

export function applySettings(next) {
  settings = normalizeSettings(next);
  revealAll();
  scan();
}

if (globalThis.chrome?.storage?.local) {
  chrome.storage.local.get("settings", (stored) => {
    settings = normalizeSettings(stored.settings);
    scheduleScan();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) applySettings(changes.settings.newValue);
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "sift-status") {
      scan();
      sendResponse({ hidden: document.querySelectorAll("[data-sift]").length, checked });
    }
  });
}

let watched = null;
let observer = null;

function watchFeed() {
  const target = document.querySelector('[role="feed"]') || document.querySelector('[role="main"]');
  if (!target || target === watched) return;
  observer?.disconnect();
  watched = target;
  observer = new MutationObserver(scheduleScan);
  observer.observe(target, { childList: true, subtree: true });
  scheduleScan();
}

setInterval(watchFeed, 1000);
