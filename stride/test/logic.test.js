import test from "node:test";
import assert from "node:assert/strict";
import { acceptPoint, routeDistance, elapsedMs, averageSpeedMps, formatDuration, startOfWeek, weekDistance, normalizeBackup } from "../src/logic.js";

test("points ignore poor accuracy, jitter, and impossible jumps", () => {
  const first = acceptPoint(null, { lat: 51.5, lon: -0.1, t: 0, accuracy: 10 });
  assert.equal(first.lat, 51.5);
  assert.equal(acceptPoint(null, { lat: 51.5, lon: -0.1, t: 0, accuracy: 80 }), null);
  assert.equal(acceptPoint(first, { lat: 51.50001, lon: -0.1, t: 4000, accuracy: 10 }), null);
  const jump = acceptPoint(first, { lat: 51.6, lon: -0.1, t: 2000, accuracy: 10 });
  assert.equal(jump, null);
  const step = acceptPoint(first, { lat: 51.5002, lon: -0.1, t: 5000, accuracy: 10 });
  assert.ok(step);
  assert.ok(routeDistance([first, step]) > 15);
});

test("elapsed time excludes pauses", () => {
  const running = { status: "running", startedAt: 0, pausedMs: 5000, pausedAt: null };
  assert.equal(elapsedMs(running, 20000), 15000);
  const paused = { status: "paused", startedAt: 0, pausedMs: 0, pausedAt: 10000 };
  assert.equal(elapsedMs(paused, 20000), 10000);
  assert.ok(Math.abs(averageSpeedMps(1500, 900000) - 1500 / 900) < 1e-9);
});

test("duration formatting", () => {
  assert.equal(formatDuration(65000), "01:05");
  assert.equal(formatDuration(3661000), "1:01:01");
});

test("week starts Monday and only sums walks from this week", () => {
  const saturday = new Date(2026, 9, 10, 15);
  assert.equal(startOfWeek(saturday).getDate(), 5);
  const walks = [
    { startedAt: new Date(2026, 9, 4, 12).toISOString(), distanceM: 1000 },
    { startedAt: new Date(2026, 9, 5, 12).toISOString(), distanceM: 2000 },
    { startedAt: new Date(2026, 9, 10, 9).toISOString(), distanceM: 500 },
  ];
  assert.equal(weekDistance(walks, saturday), 2500);
});

test("backup restore keeps walks and a weekly goal", () => {
  const restored = normalizeBackup({
    weeklyGoalKm: 12,
    walks: [{ id: "w1", startedAt: "2026-10-10T09:00:00.000Z", durationMs: 60000, distanceM: 100, points: [{ lat: 1, lon: 2, t: 1 }] }],
  });
  assert.equal(restored.weeklyGoalKm, 12);
  assert.equal(restored.walks.length, 1);
  assert.equal(restored.walks[0].points.length, 1);
});
