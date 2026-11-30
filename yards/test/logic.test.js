import test from "node:test";
import assert from "node:assert/strict";
import { haversineMetres, candidates, pickRandom, mergePlaces, osmPlaces, normalizeBackup } from "../src/logic.js";

test("a thousandth of a degree of latitude is about 111 metres", () => {
  const metres = haversineMetres({ lat: 51.5, lon: -0.1 }, { lat: 51.501, lon: -0.1 });
  assert.ok(Math.abs(metres - 111.2) < 2);
});

test("radius mode keeps playgrounds inside the distance and unlimited ignores it", () => {
  const origin = { lat: 51.5, lon: -0.1 };
  const near = { id: "a", lat: 51.501, lon: -0.1, visited: false, dismissed: false };
  const far = { id: "b", lat: 51.6, lon: -0.1, visited: true, dismissed: false };
  const hidden = { id: "c", lat: 51.501, lon: -0.1, visited: false, dismissed: true };
  assert.deepEqual(candidates([near, far, hidden], { origin, mode: "radius", radiusKm: 1, skipVisited: false }).map((p) => p.id), ["a"]);
  assert.deepEqual(candidates([near, far, hidden], { origin, mode: "unlimited", radiusKm: 1, skipVisited: true }).map((p) => p.id), ["a"]);
});

test("random pick stays inside the list", () => {
  const list = [{ id: "a" }, { id: "b" }];
  assert.equal(pickRandom(list, () => 0).id, "a");
  assert.equal(pickRandom([], () => 0), null);
});

test("reloading OpenStreetMap keeps ratings and dismissed playgrounds", () => {
  const existing = [{ id: "osm-node-1", name: "Old", lat: 1, lon: 2, rating: 4, visited: true, note: "Slide", dismissed: true, source: "osm" }];
  const incoming = osmPlaces([{ type: "node", id: 1, lat: 1.1, lon: 2.2, tags: { name: "Park" } }]);
  const merged = mergePlaces(existing, incoming);
  assert.equal(merged[0].name, "Park");
  assert.equal(merged[0].rating, 4);
  assert.equal(merged[0].dismissed, true);
  assert.equal(merged[0].note, "Slide");
});

test("backup restore keeps places and image data only", () => {
  const restored = normalizeBackup({
    places: [{ id: "custom-1", name: "Yard", lat: "51.5", lon: "-0.1", source: "custom", rating: 5 }],
    photos: [{ id: "custom-1", dataUrl: "data:image/jpeg;base64,abc" }, { id: "x", dataUrl: "<script>" }],
    mode: "unlimited",
  });
  assert.equal(restored.places.length, 1);
  assert.equal(restored.places[0].rating, 5);
  assert.equal(restored.photos.length, 1);
  assert.equal(restored.mode, "unlimited");
});
