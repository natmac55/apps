import test from "node:test";
import assert from "node:assert/strict";
import { artistName, clampRating, diaryStats, normalizeBackup, albumKey } from "../src/logic.js";

test("artist names keep MusicBrainz join phrases", () => {
  assert.equal(artistName([
    { name: "The Beatles", joinphrase: " & " },
    { name: "Tony Sheridan" },
  ]), "The Beatles & Tony Sheridan");
  assert.equal(artistName([]), "Unknown artist");
});

test("ratings snap to half stars between 0.5 and 5", () => {
  assert.equal(clampRating(0), 0);
  assert.equal(clampRating(3.2), 3);
  assert.equal(clampRating(3.3), 3.5);
  assert.equal(clampRating(9), 5);
});

test("diary stats count this year and ignore unrated logs", () => {
  const stats = diaryStats([
    { rating: 4, listenedOn: "2026-01-02" },
    { rating: 5, listenedOn: "2026-03-01" },
    { rating: 0, listenedOn: "2025-12-01" },
  ], new Date(2026, 9, 10));
  assert.deepEqual(stats, { total: 3, thisYear: 2, average: 4.5 });
});

test("backup restore drops broken rows and keeps the diary", () => {
  const restored = normalizeBackup({
    profileName: "  Nathan  ",
    logs: [{ title: "OK Computer", artist: "Radiohead", rating: 4.5, listenedOn: "2026-10-01" }, { title: "  " }],
    queue: [{ title: "In Rainbows", artist: "Radiohead" }],
  });
  assert.equal(restored.profileName, "Nathan");
  assert.equal(restored.logs.length, 1);
  assert.equal(restored.logs[0].rating, 4.5);
  assert.equal(restored.queue.length, 1);
});

test("album identity prefers the MusicBrainz id", () => {
  assert.equal(albumKey({ mbid: "abc", title: "A", artist: "B" }), "mb:abc");
  assert.equal(albumKey({ title: "A", artist: "B" }), albumKey({ title: " a ", artist: "b" }));
});
