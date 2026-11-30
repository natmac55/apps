import L from "leaflet";
import {
  acceptPoint, routeDistance, elapsedMs, averageSpeedMps, currentSpeedMps,
  formatDuration, formatKm, formatKmh, weekDistance, normalizeBackup,
} from "./logic.js";

const KEY = "stride-v1";
const ACTIVE = "stride-active-v1";
const app = document.querySelector("#app");

let state = load();
let session = loadSession();
let watchId = null;
let map;
let line;
let viewingId = null;
let message = session ? "This walk was restored and paused, so the time you were away is not counted." : "Start a walk to record time, distance, and average speed.";

function load() {
  try { return normalizeBackup(JSON.parse(localStorage.getItem(KEY) || "")); }
  catch { return normalizeBackup({}); }
}

function persist() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

function loadSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(ACTIVE) || "null");
    if (!raw || !Array.isArray(raw.points)) return null;
    if (raw.status === "running") {
      raw.pausedMs = (raw.pausedMs || 0) + Math.max(0, Date.now() - (raw.savedAt || Date.now()));
      raw.status = "paused";
      raw.pausedAt = Date.now();
    }
    return raw;
  } catch {
    return null;
  }
}

function persistSession() {
  if (!session) {
    localStorage.removeItem(ACTIVE);
    return;
  }
  session.savedAt = Date.now();
  localStorage.setItem(ACTIVE, JSON.stringify(session));
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function shell() {
  app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand"><span class="brand-mark">St</span><span><span class="brand-name">Stride</span><span class="brand-sub">Time, distance, speed</span></span></div>
        <div class="actions">
          <button type="button" class="button quiet" data-action="export">Backup</button>
          <label class="file button quiet">Restore<input id="restore" type="file" accept="application/json"></label>
        </div>
      </header>
      <section class="readout">
        <p class="time" id="time">00:00</p>
        <div class="metrics">
          <div class="metric"><span>Distance</span><strong id="distance">0.00 km</strong></div>
          <div class="metric"><span>Average speed</span><strong id="average">0.0 km/h</strong></div>
          <div class="metric"><span>Current speed</span><strong id="now">0.0 km/h</strong></div>
        </div>
        <p class="status" id="status" role="status"></p>
        <div class="actions" id="controls"></div>
      </section>
      <div id="map"></div>
      <section class="card">
        <h2>This week</h2>
        <label class="field">Distance you want to walk
          <input class="control" id="goal" type="number" min="0" max="500" step="0.5" value="${state.weeklyGoalKm ?? ""}" aria-label="Weekly distance in kilometres"> km
        </label>
        <div class="bar" id="bar" hidden><span id="bar-fill"></span></div>
        <p class="hint" id="week"></p>
      </section>
      <section class="card">
        <h2>Walks</h2>
        <div id="history"></div>
      </section>
      <p class="foot">Stride is a working title. Points and a way to charge for the app are not decided, so neither is built. The weekly distance is only a target you set. Walks stay in this browser.</p>
    </div>
  `;
  map = L.map("map");
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(map);
  map.setView([54.5, -3.5], 5);
  line = L.polyline([], { color: "#1d4e89", weight: 4 }).addTo(map);
  renderControls();
  renderHistory();
  updateReadout();
  draw(session?.points || []);
  requestAnimationFrame(() => map.invalidateSize());
}

function renderControls() {
  const running = session?.status === "running";
  const paused = session?.status === "paused";
  document.querySelector("#controls").innerHTML = running
    ? `<button type="button" class="button soft" data-action="pause">Pause</button><button type="button" class="button primary" data-action="finish">Finish</button>`
    : paused
      ? `<button type="button" class="button primary" data-action="resume">Resume</button><button type="button" class="button soft" data-action="finish">Finish</button>`
      : `<button type="button" class="button primary" data-action="start">Start walk</button>`;
}

function renderHistory() {
  const walks = [...state.walks].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const root = document.querySelector("#history");
  root.innerHTML = walks.length ? walks.map((walk) => `
    <div class="walk">
      <button type="button" class="quiet" data-action="show" data-id="${esc(walk.id)}">
        <strong>${esc(pretty(walk.startedAt))}</strong>
        <span>${esc(formatDuration(walk.durationMs))} · ${esc(formatKm(walk.distanceM))} km · ${esc(formatKmh(averageSpeedMps(walk.distanceM, walk.durationMs)))} km/h</span>
      </button>
      <button type="button" class="button danger" data-action="delete" data-id="${esc(walk.id)}">Delete</button>
    </div>
  `).join("") : `<p class="hint">Finished walks show up here.</p>`;
}

function pretty(iso) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function liveDistance() {
  return routeDistance(session?.points || []);
}

function updateReadout() {
  const now = Date.now();
  const duration = session ? elapsedMs(session, now) : 0;
  const distance = session ? liveDistance() : 0;
  document.querySelector("#time").textContent = formatDuration(duration);
  document.querySelector("#distance").textContent = `${formatKm(distance)} km`;
  document.querySelector("#average").textContent = `${formatKmh(averageSpeedMps(distance, duration))} km/h`;
  document.querySelector("#now").textContent = `${formatKmh(session?.status === "running" ? currentSpeedMps(session.points) : 0)} km/h`;
  document.querySelector("#status").textContent = message;
  const weekMetres = weekDistance(state.walks) + (session ? distance : 0);
  const week = document.querySelector("#week");
  const bar = document.querySelector("#bar");
  if (state.weeklyGoalKm) {
    const goalM = state.weeklyGoalKm * 1000;
    const pct = Math.min(100, (weekMetres / goalM) * 100);
    bar.hidden = false;
    document.querySelector("#bar-fill").style.width = `${pct}%`;
    week.textContent = `${formatKm(weekMetres)} of ${state.weeklyGoalKm} km this week, starting Monday.`;
  } else {
    bar.hidden = true;
    week.textContent = `${formatKm(weekMetres)} km walked this week. Add a distance above if you want a target.`;
  }
}

function draw(points) {
  const latlngs = (points || []).map((point) => [point.lat, point.lon]);
  line.setLatLngs(latlngs);
  if (latlngs.length === 1) map.setView(latlngs[0], 16);
  else if (latlngs.length > 1) {
    const last = latlngs[latlngs.length - 1];
    if (!map.getBounds().contains(last)) map.panTo(last);
  }
}

function startWatch() {
  if (!navigator.geolocation) {
    message = "This browser has no location access.";
    updateReadout();
    return false;
  }
  watchId = navigator.geolocation.watchPosition(onPoint, (error) => {
    message = error.code === 1 ? "Location permission was blocked." : "Waiting for a location fix…";
    updateReadout();
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  return true;
}

function stopWatch() {
  if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

function onPoint(position) {
  if (!session || session.status !== "running") return;
  const next = acceptPoint(session.points.at(-1) || null, {
    lat: position.coords.latitude,
    lon: position.coords.longitude,
    accuracy: position.coords.accuracy,
    t: Date.now(),
  });
  if (!next) return;
  session.points.push(next);
  viewingId = null;
  persistSession();
  updateReadout();
  draw(session.points);
}

app.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "start") {
    session = { status: "running", startedAt: Date.now(), pausedMs: 0, pausedAt: null, points: [] };
    viewingId = null;
    if (!startWatch()) {
      session = null;
      return;
    }
    message = "Walk started. Keep this page open.";
    persistSession();
    renderControls();
    updateReadout();
    draw([]);
  } else if (action === "pause" && session) {
    session.status = "paused";
    session.pausedAt = Date.now();
    stopWatch();
    message = "Paused. The clock is stopped.";
    persistSession();
    renderControls();
    updateReadout();
  } else if (action === "resume" && session) {
    session.pausedMs += Date.now() - (session.pausedAt || Date.now());
    session.pausedAt = null;
    session.status = "running";
    if (!startWatch()) return;
    message = "Walk resumed.";
    persistSession();
    renderControls();
    updateReadout();
  } else if (action === "finish" && session) {
    stopWatch();
    const ended = Date.now();
    const durationMs = elapsedMs(session, ended);
    const distanceM = liveDistance();
    if (distanceM < 20) {
      session = null;
      persistSession();
      message = durationMs < 15000 ? "That walk was too short to save." : "No movement was recorded, so the walk was not saved.";
      renderControls();
      updateReadout();
      draw([]);
      return;
    }
    const walk = {
      id: crypto.randomUUID(),
      startedAt: new Date(session.startedAt).toISOString(),
      endedAt: new Date(ended).toISOString(),
      durationMs,
      distanceM,
      points: session.points,
    };
    state.walks.push(walk);
    session = null;
    viewingId = walk.id;
    persist();
    persistSession();
    message = "Walk saved.";
    renderControls();
    renderHistory();
    updateReadout();
    draw(walk.points);
  } else if (action === "show") {
    const walk = state.walks.find((item) => item.id === target.dataset.id);
    if (!walk) return;
    viewingId = walk.id;
    if (walk.points.length) {
      draw(walk.points);
      if (walk.points.length > 1) map.fitBounds(line.getBounds().pad(0.2));
    }
    message = `Showing the walk from ${pretty(walk.startedAt)}.`;
    updateReadout();
  } else if (action === "delete") {
    const walk = state.walks.find((item) => item.id === target.dataset.id);
    if (!walk || !confirm("Delete this walk?")) return;
    state.walks = state.walks.filter((item) => item.id !== walk.id);
    if (viewingId === walk.id) viewingId = null;
    persist();
    renderHistory();
    updateReadout();
  } else if (action === "export") {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "stride-backup.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }
});

app.addEventListener("change", async (event) => {
  if (event.target.id === "goal") {
    const value = Number(event.target.value);
    state.weeklyGoalKm = Number.isFinite(value) && value > 0 ? Math.min(500, value) : null;
    persist();
    updateReadout();
  } else if (event.target.id === "restore" && event.target.files?.[0]) {
    try {
      const next = normalizeBackup(JSON.parse(await event.target.files[0].text()));
      if (!confirm("Restore this backup? It replaces the walks stored in this browser.")) return;
      state = next;
      persist();
      message = "Backup restored.";
      renderHistory();
      document.querySelector("#goal").value = state.weeklyGoalKm ?? "";
      updateReadout();
    } catch {
      message = "That file could not be restored.";
      updateReadout();
    }
  }
});

setInterval(() => {
  if (session?.status === "running") updateReadout();
}, 1000);

shell();
