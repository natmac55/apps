export function haversineMetres(a, b) {
  const radius = 6371000;
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δφ = ((b.lat - a.lat) * Math.PI) / 180;
  const Δλ = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatKm(metres) {
  if (!Number.isFinite(metres)) return "";
  return `${(metres / 1000).toFixed(metres >= 10000 ? 1 : 2)} km`;
}

export function candidates(places, { origin, mode, radiusKm, skipVisited }) {
  const radiusM = Number(radiusKm) * 1000;
  return places.filter((place) => {
    if (place.dismissed) return false;
    if (skipVisited && place.visited) return false;
    if (mode === "unlimited") return true;
    if (!origin || !Number.isFinite(radiusM) || radiusM <= 0) return false;
    return haversineMetres(origin, place) <= radiusM;
  });
}

export function pickRandom(list, random = Math.random) {
  if (!list.length) return null;
  const index = Math.min(list.length - 1, Math.floor(random() * list.length));
  return list[index];
}

export function mergePlaces(existing, incoming) {
  const map = new Map(existing.map((place) => [place.id, place]));
  for (const place of incoming) {
    const prev = map.get(place.id);
    if (prev) {
      map.set(place.id, { ...prev, name: place.name, lat: place.lat, lon: place.lon });
    } else {
      map.set(place.id, place);
    }
  }
  return [...map.values()];
}

export function osmPlaces(elements) {
  const places = [];
  for (const element of elements || []) {
    const lat = element.lat ?? element.center?.lat;
    const lon = element.lon ?? element.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    places.push({
      id: `osm-${element.type}-${element.id}`,
      name: element.tags?.name || "Unnamed playground",
      lat,
      lon,
      source: "osm",
      rating: null,
      visited: false,
      note: "",
      dismissed: false,
    });
  }
  return places;
}

function cleanPlace(item) {
  if (!item || typeof item !== "object") return null;
  const lat = Number(item.lat);
  const lon = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (typeof item.id !== "string" || !item.id) return null;
  const rating = Number(item.rating);
  return {
    id: item.id,
    name: String(item.name || "Playground").trim().slice(0, 120) || "Playground",
    lat,
    lon,
    source: item.source === "custom" ? "custom" : "osm",
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    visited: Boolean(item.visited),
    note: String(item.note || "").slice(0, 500),
    dismissed: Boolean(item.dismissed),
  };
}

export function normalizeBackup(raw) {
  const data = raw && typeof raw === "object" ? raw : {};
  const radiusKm = Number(data.radiusKm);
  const loadKm = Number(data.loadKm);
  const photos = Array.isArray(data.photos)
    ? data.photos.filter((item) => item && typeof item.id === "string" && typeof item.dataUrl === "string" && item.dataUrl.startsWith("data:image/"))
    : [];
  return {
    version: 1,
    places: (Array.isArray(data.places) ? data.places : []).map(cleanPlace).filter(Boolean),
    radiusKm: Number.isFinite(radiusKm) ? Math.min(50, Math.max(0.5, radiusKm)) : 5,
    loadKm: Number.isFinite(loadKm) ? Math.min(15, Math.max(0.5, loadKm)) : 3,
    mode: data.mode === "unlimited" ? "unlimited" : "radius",
    skipVisited: Boolean(data.skipVisited),
    photos,
  };
}
