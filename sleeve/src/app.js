import { artistName, yearOf, clampRating, diaryStats, albumKey, normalizeBackup } from "./logic.js";

const KEY = "sleeve-v1";
const app = document.querySelector("#app");

let state = load();
let view = "diary";
let query = "";
let results = [];
let status = "";
let searching = false;
let composer = null;
let detailId = null;

function load() {
  try {
    return normalizeBackup(JSON.parse(localStorage.getItem(KEY) || ""));
  } catch {
    return normalizeBackup({});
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

function today() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function prettyDate(iso) {
  if (!iso) return "No date";
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function coverUrl(mbid) {
  return /^[0-9a-f-]{36}$/i.test(mbid) ? `https://coverartarchive.org/release-group/${mbid}/front-250` : "";
}

function stars(rating, interactive) {
  return [1, 2, 3, 4, 5].map((n) => {
    const cls = rating >= n ? "on" : rating >= n - 0.5 ? "half" : "";
    if (!interactive) return `<span class="star ${cls}" aria-hidden="true">★</span>`;
    const label = rating === n - 0.5 ? `${n - 0.5} stars` : `${n} stars`;
    return `<button type="button" class="star ${cls}" data-action="rate" data-star="${n}" aria-label="${label}">★</button>`;
  }).join("");
}

function coverHtml(item) {
  const url = coverUrl(item.mbid);
  const initial = esc((item.title || "?").slice(0, 1));
  return `<div class="cover" aria-hidden="true"><span>${initial}</span>${url ? `<img alt="" src="${esc(url)}">` : ""}</div>`;
}

function heard(album) {
  return state.logs.some((log) => albumKey(log) === albumKey(album));
}

function sortedLogs() {
  return [...state.logs].sort((a, b) => String(b.listenedOn).localeCompare(String(a.listenedOn)) || String(b.createdAt).localeCompare(String(a.createdAt)));
}

function openComposer(album, existing) {
  composer = {
    album: {
      mbid: album.mbid || "",
      title: album.title,
      artist: album.artist,
      year: album.year || "",
      type: album.type || "",
    },
    logId: existing?.id || "",
    rating: existing?.rating || 0,
    review: existing?.review || "",
    listenedOn: existing?.listenedOn || today(),
    liked: Boolean(existing?.liked),
    createdAt: existing?.createdAt || "",
  };
  detailId = null;
  render();
}

function render() {
  const stats = diaryStats(state.logs);
  const name = state.profileName || "Your diary";
  app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="topbar-inner">
          <a class="brand" href="#diary" data-action="nav" data-view="diary">
            <span class="brand-mark">Sl</span>
            <span><span class="brand-name">Sleeve</span><span class="brand-sub">Albums you've heard</span></span>
          </a>
          <nav class="nav" aria-label="Sections">
            ${navButton("diary", "Diary")}${navButton("search", "Search")}${navButton("queue", `Queue ${state.queue.length ? state.queue.length : ""}`.trim())}
          </nav>
        </div>
      </header>
      ${view === "search" ? searchView() : view === "queue" ? queueView() : view === "detail" ? detailView() : diaryView(name, stats)}
      <footer class="foot">
        <span>Sleeve is a working title. Data stays in this browser.</span>
        <button type="button" class="quiet" data-action="export">Download backup</button>
        <label class="file quiet">Restore backup<input id="restore" type="file" accept="application/json"></label>
      </footer>
    </div>
    ${composer ? composerHtml() : ""}
  `;
}

function navButton(id, label) {
  return `<button type="button" data-action="nav" data-view="${id}" ${view === id ? 'aria-current="page"' : ""}>${esc(label)}</button>`;
}

function diaryView(name, stats) {
  const logs = sortedLogs();
  return `
    <section class="intro">
      <p class="eyebrow">Private diary</p>
      <h1>${esc(name)}</h1>
      <p class="lede">Rate and review albums. EPs and singles can be logged from search too. Following other people is not part of this version.</p>
      <label class="field">Your name
        <input class="control profile" id="profile" maxlength="40" value="${esc(state.profileName)}" placeholder="Name on the diary">
      </label>
    </section>
    <div class="stats">
      <div class="stat"><span>Albums logged</span><strong>${stats.total}</strong></div>
      <div class="stat"><span>This year</span><strong>${stats.thisYear}</strong></div>
      <div class="stat"><span>Average rating</span><strong>${stats.average ? stats.average.toFixed(1) : "—"}</strong></div>
    </div>
    ${logs.length ? `<ul class="list card" style="padding: 6px 16px">${logs.map(logRow).join("")}</ul>` : `<div class="card empty"><h2>Nothing logged yet</h2><p class="hint">Search for an album and record the first listen.</p><button type="button" class="button primary" data-action="nav" data-view="search">Search albums</button></div>`}
  `;
}

function logRow(log) {
  return `<li><button type="button" class="row" data-action="open" data-id="${esc(log.id)}">${coverHtml(log)}<span class="copy"><strong>${esc(log.title)}</strong><span>${esc(log.artist)}${log.year ? ` · ${esc(log.year)}` : ""}</span></span></button><span class="meta">${stars(log.rating, false)}<br>${esc(prettyDate(log.listenedOn))}${log.liked ? " · Liked" : ""}</span></li>`;
}

function searchView() {
  return `
    <section class="intro">
      <p class="eyebrow">MusicBrainz</p>
      <h1>Find an album</h1>
      <p class="lede">Search by album, artist, or both. Results are release groups, so a review belongs to the album rather than one pressing.</p>
    </section>
    <form class="search" id="search-form">
      <input id="q" name="q" value="${esc(query)}" placeholder="Album, artist, or both" autocomplete="off" aria-label="Search albums">
      <button class="button primary" type="submit" ${searching ? "disabled" : ""}>Search</button>
    </form>
    <p class="status" role="status">${esc(status)}</p>
    ${results.length ? `<ul class="list card" style="padding: 6px 16px">${results.map(resultRow).join("")}</ul>` : ""}
    <form class="panel manual" id="manual-form">
      <strong>Can't find it?</strong>
      <p class="hint">Add the album yourself. It stays on this browser and is not sent to MusicBrainz.</p>
      <label class="field">Album<input class="control" id="manual-title" required maxlength="200"></label>
      <label class="field">Artist<input class="control" id="manual-artist" maxlength="200"></label>
      <div class="actions" style="margin-top: 12px"><button class="button soft" type="submit">Log this album</button></div>
    </form>
  `;
}

function resultRow(album) {
  const queued = state.queue.some((item) => albumKey(item) === albumKey(album));
  return `<li><div class="row">${coverHtml(album)}<span class="copy"><strong>${esc(album.title)}</strong><span>${esc(album.artist)}${album.year ? ` · ${esc(album.year)}` : ""}${album.type ? ` · ${esc(album.type)}` : ""}${heard(album) ? " · Heard" : ""}</span></span></div><div class="actions"><button type="button" class="button primary" data-action="log" data-key="${esc(albumKey(album))}">Log</button><button type="button" class="button soft" data-action="queue" data-key="${esc(albumKey(album))}" ${queued ? "disabled" : ""}>${queued ? "In queue" : "Want to hear"}</button></div></li>`;
}

function queueView() {
  return `
    <section class="intro"><p class="eyebrow">Want to hear</p><h1>Queue</h1><p class="lede">Albums you have set aside. Logging one leaves it here until you remove it.</p></section>
    ${state.queue.length ? `<ul class="list card" style="padding: 6px 16px">${state.queue.map((item) => `<li><div class="row">${coverHtml(item)}<span class="copy"><strong>${esc(item.title)}</strong><span>${esc(item.artist)}</span></span></div><div class="actions"><button type="button" class="button primary" data-action="log" data-key="${esc(albumKey(item))}">Log</button><button type="button" class="button quiet" data-action="unqueue" data-id="${esc(item.id)}">Remove</button></div></li>`).join("")}</ul>` : `<div class="card empty"><h2>The queue is empty</h2><p class="hint">Save an album from search when you want to hear it later.</p></div>`}
  `;
}

function detailView() {
  const log = state.logs.find((item) => item.id === detailId);
  if (!log) return `<section class="intro"><h1>That log is gone</h1></section>`;
  return `
    <section class="intro">
      <button type="button" class="quiet" data-action="nav" data-view="diary">Back to diary</button>
      <div class="row" style="border: 0; padding-left: 0">${coverHtml(log)}<span class="copy"><strong style="font-size: 28px; white-space: normal">${esc(log.title)}</strong><span>${esc(log.artist)}${log.year ? ` · ${esc(log.year)}` : ""}</span></span></div>
      <p>${stars(log.rating, false)} <span class="meta">${log.rating ? esc(log.rating.toFixed(1)) : "No rating"} · ${esc(prettyDate(log.listenedOn))}${log.liked ? " · Liked" : ""}</span></p>
      ${log.review ? `<p class="review">${esc(log.review)}</p>` : `<p class="hint">No review written.</p>`}
      <div class="actions"><button type="button" class="button primary" data-action="edit" data-id="${esc(log.id)}">Edit</button><button type="button" class="button danger" data-action="delete" data-id="${esc(log.id)}">Delete</button></div>
    </section>
  `;
}

function composerHtml() {
  const album = composer.album;
  return `
    <div class="modal-layer">
      <form class="modal" id="composer">
        <p class="eyebrow">${composer.logId ? "Edit log" : "Log album"}</p>
        <h2>${esc(album.title)}</h2>
        <p class="hint">${esc(album.artist)}${album.year ? ` · ${esc(album.year)}` : ""}</p>
        <div class="stars" role="radiogroup" aria-label="Rating" style="margin-top: 12px">${stars(composer.rating, true)}</div>
        <p class="hint">${composer.rating ? `${composer.rating.toFixed(1)} out of 5. Click the left half of a star for a half.` : "Optional. Click a star, or the left half for a half star."}</p>
        <label class="field">Heard on<input class="control" id="heard-on" type="date" value="${esc(composer.listenedOn)}"></label>
        <label class="field">Review<textarea id="review" maxlength="2000" placeholder="What did you think?">${esc(composer.review)}</textarea></label>
        <label class="check"><input id="liked" type="checkbox" ${composer.liked ? "checked" : ""}> Liked</label>
        <div class="actions" style="margin-top: 16px"><button class="button primary" type="submit">Save</button><button class="button soft" type="button" data-action="close">Cancel</button></div>
      </form>
    </div>
  `;
}

function findAlbum(key) {
  return results.find((item) => albumKey(item) === key) || state.queue.find((item) => albumKey(item) === key) || null;
}

app.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "nav") {
    view = target.dataset.view || "diary";
    if (view !== "detail") detailId = null;
    composer = null;
    render();
  } else if (action === "open") {
    detailId = target.dataset.id;
    view = "detail";
    render();
  } else if (action === "log") {
    const album = findAlbum(target.dataset.key);
    if (album) openComposer(album);
  } else if (action === "queue") {
    const album = findAlbum(target.dataset.key);
    if (!album || state.queue.some((item) => albumKey(item) === albumKey(album))) return;
    state.queue.unshift({ ...album, id: crypto.randomUUID(), addedAt: new Date().toISOString() });
    persist();
    render();
  } else if (action === "unqueue") {
    state.queue = state.queue.filter((item) => item.id !== target.dataset.id);
    persist();
    render();
  } else if (action === "edit") {
    const log = state.logs.find((item) => item.id === target.dataset.id);
    if (log) openComposer(log, log);
  } else if (action === "delete") {
    const log = state.logs.find((item) => item.id === target.dataset.id);
    if (!log || !confirm(`Delete your log of ${log.title}?`)) return;
    state.logs = state.logs.filter((item) => item.id !== log.id);
    persist();
    detailId = null;
    view = "diary";
    render();
  } else if (action === "close") {
    composer = null;
    render();
  } else if (action === "rate" && composer) {
    const star = Number(target.dataset.star);
    const rect = target.getBoundingClientRect();
    const half = event.clientX - rect.left < rect.width / 2;
    composer.rating = clampRating(half ? star - 0.5 : star);
    render();
  } else if (action === "export") {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "sleeve-backup.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }
});

app.addEventListener("input", (event) => {
  if (event.target.id === "q") query = event.target.value;
  if (event.target.id === "review" && composer) composer.review = event.target.value;
  if (event.target.id === "profile") {
    state.profileName = event.target.value.slice(0, 40);
    persist();
  }
});

app.addEventListener("change", async (event) => {
  if (event.target.id === "heard-on" && composer) composer.listenedOn = event.target.value;
  if (event.target.id === "liked" && composer) composer.liked = event.target.checked;
  if (event.target.id === "restore" && event.target.files?.[0]) {
    try {
      const text = await event.target.files[0].text();
      const next = normalizeBackup(JSON.parse(text));
      if (!confirm("Restore this backup? It replaces the diary stored in this browser.")) return;
      state = next;
      persist();
      view = "diary";
      composer = null;
      status = "Backup restored.";
      render();
    } catch {
      status = "That file could not be restored.";
      render();
    }
  }
});

app.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (event.target.id === "search-form") {
    query = new FormData(event.target).get("q")?.toString().trim() || "";
    if (!query || searching) return;
    searching = true;
    status = "Searching MusicBrainz…";
    results = [];
    render();
    try {
      const response = await fetch(`/mb/ws/2/release-group?fmt=json&limit=12&query=${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      results = (data["release-groups"] || []).map((group) => ({
        mbid: group.id,
        title: group.title || "Untitled",
        artist: artistName(group["artist-credit"]),
        year: yearOf(group["first-release-date"]),
        type: group["primary-type"] || "",
      }));
      status = results.length ? `${results.length} results` : "No albums matched that search.";
    } catch {
      status = "Search failed. You can still add the album yourself below.";
    } finally {
      searching = false;
      render();
    }
  } else if (event.target.id === "manual-form") {
    const title = document.querySelector("#manual-title")?.value.trim();
    const artist = document.querySelector("#manual-artist")?.value.trim() || "Unknown artist";
    if (title) openComposer({ mbid: "", title, artist, year: "", type: "" });
  } else if (event.target.id === "composer" && composer) {
    const log = {
      id: composer.logId || crypto.randomUUID(),
      ...composer.album,
      rating: composer.rating ? clampRating(composer.rating) : 0,
      review: (document.querySelector("#review")?.value ?? composer.review).trim().slice(0, 2000),
      listenedOn: document.querySelector("#heard-on")?.value || composer.listenedOn || today(),
      liked: document.querySelector("#liked")?.checked ?? composer.liked,
      createdAt: composer.createdAt || new Date().toISOString(),
    };
    if (composer.logId) state.logs = state.logs.map((item) => item.id === log.id ? log : item);
    else state.logs.push(log);
    persist();
    composer = null;
    detailId = log.id;
    view = "detail";
    render();
  }
});

app.addEventListener("error", (event) => {
  if (event.target?.tagName === "IMG") event.target.hidden = true;
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && composer) {
    composer = null;
    render();
  }
});

render();
