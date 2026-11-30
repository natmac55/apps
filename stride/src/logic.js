export function haversineMetres(a, b) {
  const radius = 6371000;
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δφ = ((b.lat - a.lat) * Math.PI) / 180;
  const Δλ = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function acceptPoint(prev, next) {
  if (!next || !Number.isFinite(next.lat) || !Number.isFinite(next.lon)) return null;
  if (Number.isFinite(next.accuracy) && next.accuracy > 50) return null;
  const point = { lat: next.lat, lon: next.lon, t: next.t, accuracy: next.accuracy ?? null };
  if (!prev) return point;
  const dt = (next.t - prev.t) / 1000;
  if (dt < 1) return null;
  const metres = haversineMetres(prev, next);
  if (metres < 5) return null;
  if (metres / dt > 12) return null;
  return point;
}

export function routeDistance(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += haversineMetres(points[i - 1], points[i]);
  return total;
}

export function elapsedMs(session, now) {
  if (!session) return 0;
  const end = session.status === "paused" && session.pausedAt ? session.pausedAt : now;
  return Math.max(0, end - session.startedAt - (session.pausedMs || 0));
}

export function averageSpeedMps(distanceM, durationMs) {
  if (!durationMs || durationMs <= 0) return 0;
  return distanceM / (durationMs / 1000);
}

export function currentSpeedMps(points) {
  if (!points || points.length < 2) return 0;
  const a = points[points.length - 2];
  const b = points[points.length - 1];
  const dt = (b.t - a.t) / 1000;
  if (dt <= 0) return 0;
  return haversineMetres(a, b) / dt;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatKm(metres) {
  const value = Number(metres) / 1000;
  if (!Number.isFinite(value)) return "0.00";
  return value.toFixed(value >= 10 ? 1 : 2);
}

export function formatKmh(mps) {
  const value = Number(mps) * 3.6;
  if (!Number.isFinite(value)) return "0.0";
  return value.toFixed(1);
}

export function startOfWeek(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const day = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - day);
  return start;
}

export function weekDistance(walks, now = new Date()) {
  const start = startOfWeek(now).getTime();
  const end = start + 7 * 24 * 60 * 60 * 1000;
  return (Array.isArray(walks) ? walks : []).reduce((sum, walk) => {
    const t = new Date(walk.startedAt).getTime();
    return t >= start && t < end ? sum + Number(walk.distanceM || 0) : sum;
  }, 0);
}

function cleanPoint(point) {
  if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lon))) return null;
  return { lat: Number(point.lat), lon: Number(point.lon), t: Number(point.t) || 0, accuracy: Number.isFinite(Number(point.accuracy)) ? Number(point.accuracy) : null };
}

export function cleanWalk(item) {
  if (!item || typeof item !== "object") return null;
  const started = new Date(item.startedAt);
  if (Number.isNaN(started.getTime())) return null;
  return {
    id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
    startedAt: started.toISOString(),
    endedAt: new Date(item.endedAt || started).toISOString(),
    durationMs: Math.max(0, Number(item.durationMs) || 0),
    distanceM: Math.max(0, Number(item.distanceM) || 0),
    points: (Array.isArray(item.points) ? item.points : []).map(cleanPoint).filter(Boolean),
  };
}

export function normalizeBackup(raw) {
  const data = raw && typeof raw === "object" ? raw : {};
  const goal = Number(data.weeklyGoalKm);
  return {
    version: 1,
    weeklyGoalKm: Number.isFinite(goal) && goal > 0 ? Math.min(500, goal) : null,
    walks: (Array.isArray(data.walks) ? data.walks : []).map(cleanWalk).filter(Boolean),
  };
}
