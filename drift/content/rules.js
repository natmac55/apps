/**
 * Pure rule logic for Drift — used by content script and unit tests.
 * No DOM access here.
 */
import {
  CLUTTER_SHELF_PHRASES,
  NON_SUB_MARKERS,
  PLAYABLES_SHELF_PHRASES,
  STRONG_HOME_SHELF_PHRASES,
  channelInAllowlist,
  isHomePath,
  isSubscriptionsPath,
  normalizeMatchText,
  parseLineList,
} from "../shared/defaults.js";

/**
 * @typedef {object} CardInfo
 * @property {string} title
 * @property {string} channel
 * @property {string[]} [channels] all creators on collab / multi-owner cards
 * @property {string} [ariaLabel]
 * @property {string} [badgeText]
 * @property {boolean} [isShort]
 * @property {boolean} [isShelf]
 * @property {string} [shelfTitle]
 * @property {boolean} [isPromoted]
 * @property {string} [pathname] page path (e.g. location.pathname)
 * @property {boolean} [hasSubscribeCta] clear Subscribe (not Subscribed) CTA on card
 * @property {boolean} [isNonSubInterlope] Recommended / For you / known non-sub marker
 * @property {string} [nonSubMarkerText] text that triggered the non-sub marker
 */

/**
 * @typedef {object} DriftSettings
 * @property {boolean} enabled
 * @property {boolean} hideShorts
 * @property {boolean} hidePromoted
 * @property {boolean} hideClutterShelves
 * @property {boolean} hideStrongHomeCleanup
 * @property {boolean} hidePlayables
 * @property {boolean} hideNonSubs
 * @property {boolean} hideHomeNonSubs
 * @property {boolean} hideBlockedChannels
 * @property {boolean} hidePhrases
 * @property {string} blockedChannels
 * @property {string} phrases
 * @property {string[]} [subscribedAllowlist] scraped channel names (Home non-sub filter)
 */

/**
 * True when shelf/title text matches a Playables phrase.
 * @param {string} shelf
 * @param {string} title
 */
export function matchesPlayablesShelf(shelf, title) {
  const s = normalizeMatchText(shelf);
  const t = normalizeMatchText(title);
  for (const phrase of PLAYABLES_SHELF_PHRASES) {
    if (s.includes(phrase) || t === phrase || t.includes(phrase)) return true;
  }
  return false;
}

/**
 * Decide why a card should be hidden, or null if it should stay.
 * @param {CardInfo} card
 * @param {DriftSettings} settings
 * @returns {string|null} reason key
 */
export function matchHideReason(card, settings) {
  if (!settings || settings.enabled === false) return null;

  const title = normalizeMatchText(card.title);
  const channel = normalizeMatchText(card.channel);
  const aria = normalizeMatchText(card.ariaLabel);
  const badge = normalizeMatchText(card.badgeText);
  const shelf = normalizeMatchText(card.shelfTitle);
  const haystack = [title, channel, aria, badge, shelf].filter(Boolean).join(" ");
  const pathname = card.pathname || "";

  if (settings.hideShorts) {
    if (card.isShort) return "shorts";
    if (/\bshorts?\b/.test(shelf) && card.isShelf) return "shorts";
    if (badge === "shorts" || badge.includes("short")) return "shorts";
  }

  if (settings.hidePromoted) {
    if (card.isPromoted) return "promoted";
    if (
      /\b(sponsored|promoted|ad ·|paid promotion)\b/.test(badge) ||
      /\b(sponsored|promoted)\b/.test(haystack)
    ) {
      return "promoted";
    }
  }

  // Dedicated Playables toggle — any page; shelf containers with matching titles.
  if (settings.hidePlayables && (card.isShelf || shelf)) {
    if (matchesPlayablesShelf(shelf, title)) return "playables";
  }

  if (settings.hideClutterShelves && (card.isShelf || shelf)) {
    for (const phrase of CLUTTER_SHELF_PHRASES) {
      if (shelf.includes(phrase) || title === phrase) {
        return "clutter";
      }
    }
  }

  // Stronger Home cleanup — independent of clutter shelves; Home paths only.
  if (
    settings.hideStrongHomeCleanup &&
    isHomePath(pathname) &&
    (card.isShelf || shelf)
  ) {
    for (const phrase of STRONG_HOME_SHELF_PHRASES) {
      if (shelf.includes(phrase) || title === phrase) {
        return "strong-home";
      }
    }
  }

  // Subscriptions: hide clear non-sub interlopes only when detectable.
  // Prefer precision — uncertain cards stay visible.
  if (settings.hideNonSubs && isSubscriptionsPath(pathname)) {
    if (card.hasSubscribeCta) return "non-sub";
    if (card.isNonSubInterlope) return "non-sub";
    const markerHay = normalizeMatchText(
      [shelf, badge, aria, card.nonSubMarkerText, title].filter(Boolean).join(" ")
    );
    for (const marker of NON_SUB_MARKERS) {
      if (markerHay.includes(marker)) return "non-sub";
    }
  }

  // Home: hide non-subscribed channels via scraped allowlist + Subscribe CTAs.
  // Independent of hideNonSubs. If allowlist is empty, do not hide everything —
  // only clear Subscribe-CTA cards (aggressive channel filtering is skipped).
  // Collabs: every listed creator must be in the allowlist, or the card hides.
  if (settings.hideHomeNonSubs && isHomePath(pathname)) {
    if (card.hasSubscribeCta) return "home-non-sub";
    const allowlist = Array.isArray(settings.subscribedAllowlist)
      ? settings.subscribedAllowlist
      : [];
    if (allowlist.length > 0) {
      const creators = Array.isArray(card.channels) && card.channels.length
        ? card.channels.map(normalizeMatchText).filter(Boolean)
        : channel
          ? [channel]
          : [];
      if (creators.length > 0) {
        const allAllowed = creators.every((name) =>
          channelInAllowlist(name, allowlist)
        );
        if (!allAllowed) return "home-non-sub";
      }
    }
  }

  if (settings.hideBlockedChannels && channel) {
    const blocked = parseLineList(settings.blockedChannels).map(normalizeMatchText);
    for (const name of blocked) {
      if (!name) continue;
      if (channel === name || channel.includes(name)) {
        return "blocked-channel";
      }
      // Allow short exact handles only when the listed name is at least 3 chars
      if (name.length >= 3 && name.includes(channel) && channel.length >= 3) {
        return "blocked-channel";
      }
    }
  }

  if (settings.hidePhrases) {
    const phrases = parseLineList(settings.phrases).map(normalizeMatchText);
    for (const phrase of phrases) {
      if (!phrase) continue;
      if (haystack.includes(phrase)) return "phrase";
    }
  }

  return null;
}

/**
 * Aggregate hide stats for the popup.
 * @param {Array<{reason: string|null}>} results
 */
export function summarizeCounts(results) {
  const total = results.length;
  const hidden = results.filter((r) => r.reason).length;
  /** @type {Record<string, number>} */
  const byReason = {};
  for (const r of results) {
    if (!r.reason) continue;
    byReason[r.reason] = (byReason[r.reason] || 0) + 1;
  }
  return { total, hidden, byReason };
}
