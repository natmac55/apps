export function artistName(credit) {
  if (!Array.isArray(credit) || credit.length === 0) return "Unknown artist";
  return credit.map((part, index) => {
    const name = part?.name || part?.artist?.name || "Unknown artist";
    if (index === credit.length - 1) return name;
    return name + (part?.joinphrase ?? ", ");
  }).join("");
}

export function yearOf(value) {
  const match = String(value || "").match(/^(\d{4})/);
  return match ? match[1] : "";
}

export function clampRating(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const stepped = Math.round(n * 2) / 2;
  return Math.min(5, Math.max(0.5, stepped));
}

export function diaryStats(logs, now = new Date()) {
  const list = Array.isArray(logs) ? logs : [];
  const year = String(now.getFullYear());
  const rated = list.filter((log) => Number(log.rating) > 0);
  const average = rated.length
    ? rated.reduce((sum, log) => sum + Number(log.rating), 0) / rated.length
    : 0;
  return {
    total: list.length,
    thisYear: list.filter((log) => String(log.listenedOn || "").startsWith(year)).length,
    average: Math.round(average * 10) / 10,
  };
}

export function albumKey(album) {
  if (album?.mbid) return `mb:${album.mbid}`;
  return `manual:${String(album?.title || "").trim().toLowerCase()}|${String(album?.artist || "").trim().toLowerCase()}`;
}

function cleanText(value, max) {
  return String(value || "").trim().slice(0, max);
}

export function cleanLog(item) {
  if (!item || typeof item !== "object" || !cleanText(item.title, 200)) return null;
  return {
    id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
    mbid: typeof item.mbid === "string" ? item.mbid : "",
    title: cleanText(item.title, 200),
    artist: cleanText(item.artist, 200) || "Unknown artist",
    year: yearOf(item.year),
    type: cleanText(item.type, 40),
    rating: item.rating ? clampRating(item.rating) : 0,
    review: cleanText(item.review, 2000),
    listenedOn: /^\d{4}-\d{2}-\d{2}$/.test(item.listenedOn) ? item.listenedOn : "",
    liked: Boolean(item.liked),
    createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
  };
}

export function cleanQueueItem(item) {
  if (!item || typeof item !== "object" || !cleanText(item.title, 200)) return null;
  return {
    id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
    mbid: typeof item.mbid === "string" ? item.mbid : "",
    title: cleanText(item.title, 200),
    artist: cleanText(item.artist, 200) || "Unknown artist",
    year: yearOf(item.year),
    type: cleanText(item.type, 40),
    addedAt: typeof item.addedAt === "string" ? item.addedAt : new Date().toISOString(),
  };
}

export function normalizeBackup(raw) {
  const data = raw && typeof raw === "object" ? raw : {};
  const logs = (Array.isArray(data.logs) ? data.logs : []).map(cleanLog).filter(Boolean);
  const queue = (Array.isArray(data.queue) ? data.queue : []).map(cleanQueueItem).filter(Boolean);
  return {
    version: 1,
    profileName: cleanText(data.profileName, 40),
    logs,
    queue,
  };
}
