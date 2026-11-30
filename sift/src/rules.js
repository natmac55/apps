export const DEFAULT_SETTINGS = {
  sponsored: true,
  suggested: true,
  reels: true,
  people: true,
  groups: true,
  strangers: true,
  keywords: [],
  accounts: [],
};

const CATEGORIES = ["sponsored", "suggested", "reels", "people", "groups", "strangers"];

export function normalizeSettings(input) {
  const source = input && typeof input === "object" ? input : {};
  const settings = {
    keywords: normalizeKeywords(source.keywords),
    accounts: normalizeKeywords(source.accounts),
  };
  for (const category of CATEGORIES) settings[category] = source[category] !== false;
  return settings;
}

export function normalizeKeywords(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(/\n+/);
  const seen = new Set();
  const keywords = [];
  for (const item of list) {
    const word = String(item).trim().toLowerCase();
    if (!word || word.length > 80 || seen.has(word)) continue;
    seen.add(word);
    keywords.push(word);
    if (keywords.length === 50) break;
  }
  return keywords;
}

function stripNoise(value) {
  return String(value || "")
    .replace(/[\u200b-\u200d\ufeff\u2060\u00ad]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Like stripNoise, but keeps newlines so a lone "Ad" line stays detectable. */
function stripNoiseKeepLines(value) {
  return String(value || "")
    .replace(/[\u200b-\u200d\ufeff\u2060\u00ad]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

function shortLabel(labels, pattern) {
  return labels.some((label) => pattern.test(label));
}

/** Rebuild "Sponsored" when Facebook puts each letter in its own span. */
export function mergeLetterLabels(labels) {
  const merged = [];
  let run = "";
  for (const label of labels) {
    const clean = stripNoise(label);
    if (clean.length === 1 && /[A-Za-z]/.test(clean)) {
      run += clean;
      continue;
    }
    if (run) {
      merged.push(run);
      run = "";
    }
    if (clean) merged.push(clean);
  }
  if (run) merged.push(run);
  return merged;
}

const AD_CTA = /^(order now|shop now|play game|download|sign up|get offer|book now|apply now|watch more|send message|learn more|buy now|subscribe|install now|contact us)$/i;
const AD_DOMAIN = /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\.[a-z]{2,})?$/i;

function looksSponsored(post, labels) {
  if (post?.ad) return true;
  const merged = mergeLetterLabels(labels);
  // Facebook now often shows a short "Ad" label instead of "Sponsored"
  if (shortLabel(merged, /^(ad|advertisement|sponsored)\b/i)) return true;
  if (shortLabel(merged, /^paid partnership$/i)) return true;
  if (shortLabel(merged, /^partner content$/i)) return true;
  // Near the top of a post: a lone "Ad" / "Sponsored" line or with ·
  const head = stripNoiseKeepLines((post?.text || "").slice(0, 500));
  if (/(^|\n)\s*(ad|advertisement|sponsored)(\s*[·•|]|\s*$)/im.test(head)) return true;
  // Domain strip + commerce CTA (Fit Litter style cards)
  if (merged.some((label) => AD_CTA.test(label)) && merged.some((label) => AD_DOMAIN.test(label) && !/facebook\.com/i.test(label))) {
    return true;
  }
  return false;
}

export function hideReason(post, settings) {
  const prefs = normalizeSettings(settings);
  const labels = (post?.labels || [])
    .map((label) => stripNoise(label))
    .filter((label) => label && label.length <= 80);
  const text = `${labels.join("\n")}\n${post?.text || ""}`.toLowerCase();

  if (prefs.sponsored && looksSponsored(post, labels)) return "sponsored";
  if (prefs.suggested && shortLabel(labels, /^suggested for you$/i)) return "suggested";
  if (prefs.reels && (post?.reel || shortLabel(labels, /^reels?$/i))) return "reels";
  if (prefs.people && shortLabel(labels, /^people you may know$/i)) return "people";
  if (prefs.groups && shortLabel(labels, /^groups you (might|may) like$/i)) return "groups";
  if (prefs.accounts.length) {
    const names = new Set(labels.map((label) => label.toLowerCase()));
    if (prefs.accounts.some((account) => names.has(account))) return "account";
  }
  if (prefs.strangers && shortLabel(labels, /^(follow|join|join group)$/i)) return "strangers";
  for (const keyword of prefs.keywords) {
    if (text.includes(keyword)) return "keyword";
  }
  return null;
}
