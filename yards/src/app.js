import L from "leaflet";
import { haversineMetres, formatKm, candidates, pickRandom, mergePlaces, osmPlaces, normalizeBackup } from "./logic.js";
import { getPhoto, putPhoto, deletePhoto, allPhotos, replacePhotos, compressImage } from "./photos.js";

const KEY = "yards-v1";
const app = document.querySelector("#app");

let state = load();
let map;
let markers;
let userLocation = null;
let selectedId = null;
let addMode = false;
let draftPin = null;
let townQuery = "";
let towns = [];
let message = "Search for a town, or use your location, then load playgrounds.";
let busy = false;

function load() {
  try {
    const saved = normalizeBackup(JSON.parse(localStorage.getItem(KEY) || ""));
    delete saved.photos;
    return saved;
  } catch {
    const fresh = normalizeBackup({});
    delete fresh.photos;
    return fresh;
  }
}

function persist() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function visiblePlaces() {
  return state.places.filter((place) => !place.dismissed);
}

function origin() {
  if (userLocation) return userLocation;
  if (!map) return null;
  const center = map.getCenter();
  return { lat: center.lat, lon: center.lng };
}

function selected() {
  return state.places.find((place) => place.id === selectedId && !place.dismissed) || null;
}

function shell() {
  app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand"><span class="brand-mark">Y</span><span><span class="brand-name">Yards</span><span class="brand-sub">Playgrounds nearby</span></span></div>
        <div class="actions">
          <button type="button" class="button quiet" data-action="export">Backup</button>
          <label class="file button quiet">Restore<input id="restore" type="file" accept="application/json"></label>
        </div>
      </header>
      <div class="workspace">
        <div id="map"></div>
        <aside class="panel" id="panel"></aside>
      </div>
    </div>
  `;
  map = L.map("map");
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(map);
  map.setView([54.5, -3.5], 6);
  markers = L.layerGroup().addTo(map);
  map.on("click", (event) => {
    if (!addMode) return;
    draftPin = { lat: event.latlng.lat, lon: event.latlng.lng };
    addMode = false;
    map.getContainer().style.cursor = "";
    renderPanel();
  });
  renderPanel();
  syncMarkers();
  requestAnimationFrame(() => map.invalidateSize());
}

function renderPanel() {
  const place = selected();
  const list = [...visiblePlaces()].sort((a, b) => {
    const from = origin();
    if (!from) return a.name.localeCompare(b.name);
    return haversineMetres(from, a) - haversineMetres(from, b);
  });
  const shown = list.slice(0, 40);
  document.querySelector("#panel").innerHTML = `
    <p class="status" role="status">${esc(message)}</p>
    <form id="town-form" class="actions">
      <input class="control" id="town" value="${esc(townQuery)}" placeholder="Town or postcode" aria-label="Search for a place" style="flex:1">
      <button class="button soft" type="submit">Go</button>
    </form>
    ${towns.map((town) => `<button type="button" class="town" data-action="town" data-lat="${town.lat}" data-lon="${town.lon}">${esc(town.name)}</button>`).join("")}
    <div class="actions" style="margin-top:10px">
      <button type="button" class="button soft" data-action="locate">Use my location</button>
      <button type="button" class="button primary" data-action="load" ${busy ? "disabled" : ""}>Load playgrounds</button>
    </div>
    <label class="field">Load within
      <input class="control" id="load-km" type="number" min="0.5" max="15" step="0.5" value="${state.loadKm}"> km of the map centre
    </label>
    <div class="card">
      <h2>Choose somewhere</h2>
      <div class="choice">
        <label><input type="radio" name="mode" value="radius" ${state.mode === "radius" ? "checked" : ""}> All in radius</label>
        <label><input type="radio" name="mode" value="unlimited" ${state.mode === "unlimited" ? "checked" : ""}> Unlimited</label>
      </div>
      <p class="hint">All in radius uses every playground within the distance below. Unlimited uses every playground loaded on the map, with no distance cap.</p>
      <label class="field">Radius
        <input class="control" id="radius-km" type="number" min="0.5" max="50" step="0.5" value="${state.radiusKm}"> km
      </label>
      <label class="check"><input id="skip-visited" type="checkbox" ${state.skipVisited ? "checked" : ""}> Skip ones I've already visited</label>
      <button type="button" class="button primary" data-action="random" style="margin-top:10px">Pick at random</button>
    </div>
    ${draftPin ? pinForm() : ""}
    <div class="actions" style="margin-top:12px">
      <button type="button" class="button soft" data-action="add">${addMode ? "Click the map…" : "Drop a pin"}</button>
      ${addMode ? `<button type="button" class="button quiet" data-action="cancel-add">Cancel</button>` : ""}
    </div>
    ${place ? detailHtml(place) : ""}
    <div class="card">
      <h2>${list.length} playground${list.length === 1 ? "" : "s"}</h2>
      ${shown.map((item) => `<button type="button" class="place" data-action="select" data-id="${esc(item.id)}"><span><strong>${esc(item.name)}</strong><span>${item.visited ? "Visited" : "Not visited"}${item.rating ? ` · ${item.rating}/5` : ""}</span></span><span class="meta">${origin() ? esc(formatKm(haversineMetres(origin(), item))) : ""}</span></button>`).join("")}
      ${list.length > shown.length ? `<p class="hint">${list.length - shown.length} more are on the map.</p>` : ""}
      ${list.length === 0 ? `<p class="hint">Nothing loaded yet.</p>` : ""}
    </div>
    <p class="hint">Playground locations are from OpenStreetMap. Yards is a working title. Your ratings, photos, and visits stay in this browser.</p>
  `;
  if (place) showPhoto(place.id);
}

function pinForm() {
  return `<form class="card" id="pin-form"><h2>New playground</h2><label class="field">Name<input class="control" id="pin-name" required maxlength="120" placeholder="Name"></label><div class="actions" style="margin-top:10px"><button class="button primary" type="submit">Save pin</button><button class="button quiet" type="button" data-action="cancel-pin">Cancel</button></div></form>`;
}

function detailHtml(place) {
  const from = origin();
  return `
    <article class="card">
      <h2>${esc(place.name)}</h2>
      <p class="meta">${place.source === "custom" ? "Added by you" : "OpenStreetMap"}${from ? ` · ${esc(formatKm(haversineMetres(from, place)))}` : ""}</p>
      <img class="photo" id="photo" alt="" hidden>
      <div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star ${place.rating >= n ? "on" : ""}" data-action="rate" data-star="${n}" aria-label="${n} star${n === 1 ? "" : "s"}">★</button>`).join("")}</div>
      <label class="check"><input id="visited" type="checkbox" ${place.visited ? "checked" : ""}> I've been here</label>
      <label class="field">Note<textarea id="note" maxlength="500">${esc(place.note)}</textarea></label>
      <div class="actions" style="margin-top:10px">
        <label class="file button soft">Add photo<input id="photo-file" type="file" accept="image/*"></label>
        <button type="button" class="button danger" data-action="remove">${place.source === "custom" ? "Delete" : "Hide"}</button>
      </div>
    </article>
  `;
}

async function showPhoto(id) {
  const url = await getPhoto(id);
  const image = document.querySelector("#photo");
  if (!image || selectedId !== id || !url) return;
  image.src = url;
  image.hidden = false;
}

function syncMarkers() {
  markers.clearLayers();
  if (userLocation) {
    L.circleMarker([userLocation.lat, userLocation.lon], {
      radius: 7, color: "#1d4e89", weight: 2, fillColor: "#8eb7e8", fillOpacity: 1,
    }).addTo(markers);
  }
  for (const place of visiblePlaces()) {
    const chosen = place.id === selectedId;
    const marker = L.circleMarker([place.lat, place.lon], {
      radius: chosen ? 11 : 8,
      color: chosen ? "#142a46" : "#1f7a4d",
      weight: 2,
      fillColor: place.visited ? "#f4c66e" : "#b9f2d2",
      fillOpacity: 0.95,
    });
    marker.on("click", (event) => {
      L.DomEvent.stopPropagation(event);
      selectedId = place.id;
      draftPin = null;
      renderPanel();
      syncMarkers();
    });
    marker.addTo(markers);
  }
}

function selectPlace(id, fly) {
  const place = state.places.find((item) => item.id === id);
  if (!place) return;
  selectedId = id;
  if (fly) map.setView([place.lat, place.lon], Math.max(map.getZoom(), 16));
  renderPanel();
  syncMarkers();
}

app.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "locate") {
    if (!navigator.geolocation) {
      message = "This browser has no location access. Search for a town instead.";
      renderPanel();
      return;
    }
    navigator.geolocation.getCurrentPosition((position) => {
      userLocation = { lat: position.coords.latitude, lon: position.coords.longitude };
      map.setView([userLocation.lat, userLocation.lon], 14);
      message = "Map centred on your location.";
      renderPanel();
      syncMarkers();
    }, () => {
      message = "Location was blocked. Search for a town instead.";
      renderPanel();
    }, { enableHighAccuracy: true, timeout: 10000 });
  } else if (action === "load") {
    await loadPlaygrounds();
  } else if (action === "town") {
    map.setView([Number(target.dataset.lat), Number(target.dataset.lon)], 14);
    towns = [];
    message = "Map moved. Load playgrounds for this area.";
    renderPanel();
  } else if (action === "add") {
    addMode = !addMode;
    draftPin = null;
    map.getContainer().style.cursor = addMode ? "crosshair" : "";
    message = addMode ? "Click the map to drop a playground pin." : message;
    renderPanel();
  } else if (action === "cancel-add" || action === "cancel-pin") {
    addMode = false;
    draftPin = null;
    map.getContainer().style.cursor = "";
    renderPanel();
  } else if (action === "select") {
    selectPlace(target.dataset.id, true);
  } else if (action === "random") {
    const pool = candidates(state.places, {
      origin: origin(),
      mode: state.mode,
      radiusKm: state.radiusKm,
      skipVisited: state.skipVisited,
    });
    const place = pickRandom(pool);
    if (!place) {
      message = state.mode === "radius"
        ? "Nothing inside that radius. Load playgrounds or widen it."
        : "No playgrounds to choose from yet.";
      renderPanel();
      return;
    }
    message = `Chosen: ${place.name}`;
    selectPlace(place.id, true);
  } else if (action === "rate" && selected()) {
    const rating = Number(target.dataset.star);
    selected().rating = selected().rating === rating ? null : rating;
    persist();
    renderPanel();
    syncMarkers();
  } else if (action === "remove" && selected()) {
    const place = selected();
    if (place.source === "custom") {
      state.places = state.places.filter((item) => item.id !== place.id);
      await deletePhoto(place.id);
    } else {
      place.dismissed = true;
    }
    selectedId = null;
    persist();
    message = place.source === "custom" ? "Pin deleted." : "Hidden on this browser. Loading the area again will not bring it back.";
    renderPanel();
    syncMarkers();
  } else if (action === "export") {
    const photos = await allPhotos();
    const blob = new Blob([JSON.stringify({ ...state, photos }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "yards-backup.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }
});

app.addEventListener("change", async (event) => {
  if (event.target.name === "mode") {
    state.mode = event.target.value === "unlimited" ? "unlimited" : "radius";
    persist();
  } else if (event.target.id === "load-km" || event.target.id === "radius-km") {
    if (event.target.id === "load-km") state.loadKm = clampKm(event.target.value, 0.5, 15, state.loadKm);
    if (event.target.id === "radius-km") state.radiusKm = clampKm(event.target.value, 0.5, 50, state.radiusKm);
    persist();
  } else if (event.target.id === "visited" && selected()) {
    selected().visited = event.target.checked;
    persist();
    syncMarkers();
    renderPanel();
  } else if (event.target.id === "skip-visited") {
    state.skipVisited = event.target.checked;
    persist();
  } else if (event.target.id === "photo-file" && selected() && event.target.files?.[0]) {
    try {
      await putPhoto(selectedId, await compressImage(event.target.files[0]));
      message = "Photo saved on this browser.";
      renderPanel();
    } catch {
      message = "That photo could not be saved.";
      renderPanel();
    }
  } else if (event.target.id === "restore" && event.target.files?.[0]) {
    try {
      const next = normalizeBackup(JSON.parse(await event.target.files[0].text()));
      if (!confirm("Restore this backup? It replaces playgrounds stored in this browser.")) return;
      await replacePhotos(next.photos);
      delete next.photos;
      state = next;
      selectedId = null;
      persist();
      message = "Backup restored.";
      renderPanel();
      syncMarkers();
    } catch {
      message = "That file could not be restored.";
      renderPanel();
    }
  }
});

app.addEventListener("input", (event) => {
  if (event.target.id === "town") townQuery = event.target.value;
  if (event.target.id === "note" && selected()) {
    selected().note = event.target.value.slice(0, 500);
    persist();
  }
});

app.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (event.target.id === "town-form") {
    const q = townQuery.trim();
    if (!q || busy) return;
    busy = true;
    message = "Searching…";
    renderPanel();
    try {
      const response = await fetch(`/nominatim/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`);
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      towns = (Array.isArray(data) ? data : []).map((item) => ({
        name: item.display_name,
        lat: Number(item.lat),
        lon: Number(item.lon),
      })).filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon));
      message = towns.length ? "Pick a result to move the map." : "No places matched that search.";
    } catch {
      message = "Place search failed.";
    } finally {
      busy = false;
      renderPanel();
    }
  } else if (event.target.id === "pin-form" && draftPin) {
    const name = document.querySelector("#pin-name")?.value.trim();
    if (!name) return;
    const place = {
      id: `custom-${crypto.randomUUID()}`,
      name,
      lat: draftPin.lat,
      lon: draftPin.lon,
      source: "custom",
      rating: null,
      visited: false,
      note: "",
      dismissed: false,
    };
    state.places.push(place);
    draftPin = null;
    persist();
    message = "Pin saved.";
    selectPlace(place.id, false);
  }
});

function clampKm(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function postOverpass(query) {
  const paths = ["/osmfr/api/interpreter", "/overpass/api/interpreter"];
  let lastError = new Error("OpenStreetMap could not be reached.");
  for (const path of paths) {
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: query,
      });
      if (response.ok) return response.json();
      lastError = new Error(response.status === 429 || response.status === 504
        ? "OpenStreetMap is busy. Try again in a moment."
        : `OpenStreetMap returned ${response.status}.`);
    } catch {
      lastError = new Error("OpenStreetMap could not be reached.");
    }
  }
  throw lastError;
}

async function loadPlaygrounds() {
  const center = map.getCenter();
  const metres = Math.round(clampKm(state.loadKm, 0.5, 15, 3) * 1000);
  const query = `[out:json][timeout:25];(node["leisure"="playground"](around:${metres},${center.lat},${center.lng});way["leisure"="playground"](around:${metres},${center.lat},${center.lng}););out center tags;`;
  busy = true;
  message = "Loading playgrounds from OpenStreetMap…";
  renderPanel();
  try {
    const data = await postOverpass(query);
    const incoming = osmPlaces(data.elements);
    state.places = mergePlaces(state.places, incoming);
    persist();
    message = incoming.length ? `Loaded ${incoming.length} playgrounds around the map centre.` : "No playgrounds in that area. Try a town centre, or drop your own pin.";
    if (incoming.length === 1) map.setView([incoming[0].lat, incoming[0].lon], 16);
    else if (incoming.length > 1) map.fitBounds(incoming.map((place) => [place.lat, place.lon]), { maxZoom: 15, padding: [24, 24] });
  } catch (error) {
    message = `${error.message || "OpenStreetMap could not be reached."} You can still drop your own pin.`;
  } finally {
    busy = false;
    renderPanel();
    syncMarkers();
  }
}

shell();
