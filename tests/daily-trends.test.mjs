import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyTrend } from "../src/lib/daily-trends.js";

const range = { startDate: "2026-12-20", endDate: "2026-12-23" };

test("builds a chronological daily series and fills absent dates with zero", () => {
  const result = buildDailyTrend({
    range,
    searchConsoleDaily: [
      { date: "20261223", clicks: 8, impressions: 80 },
      { date: "20261220", clicks: 3, impressions: 30 },
    ],
    metric: "clicks",
  });
  assert.deepEqual(result, [
    { date: "2026-12-20", value: 3 },
    { date: "2026-12-21", value: 0 },
    { date: "2026-12-22", value: 0 },
    { date: "2026-12-23", value: 8 },
  ]);
});

test("supports Search Console impressions and GA4 sessions independently", () => {
  const search = buildDailyTrend({
    range,
    searchConsoleDaily: [{ date: "2026-12-21", clicks: 2, impressions: 44 }],
    analyticsDaily: [{ date: "20261221", sessions: 19 }],
    metric: "impressions",
  });
  const analytics = buildDailyTrend({
    range,
    searchConsoleDaily: [{ date: "2026-12-21", clicks: 2, impressions: 44 }],
    analyticsDaily: [{ date: "20261221", sessions: 19 }],
    metric: "sessions",
  });
  assert.equal(search[1].value, 44);
  assert.equal(analytics[1].value, 19);
});

test("aggregates duplicate dates and ignores malformed, negative or non-finite rows", () => {
  const result = buildDailyTrend({
    range: { startDate: "2026-12-20", endDate: "2026-12-20" },
    searchConsoleDaily: [
      { date: "20261220", clicks: 2 },
      { date: "2026-12-20", clicks: 5 },
      { date: "2026-13-20", clicks: 99 },
      { date: "20261220", clicks: -4 },
      { date: "20261220", clicks: Number.NaN },
    ],
    metric: "clicks",
  });
  assert.deepEqual(result, [{ date: "2026-12-20", value: 7 }]);
});

test("returns no points for invalid ranges or unsupported metrics", () => {
  assert.deepEqual(buildDailyTrend({ range: { startDate: "bad", endDate: "2026-12-23" } }), []);
  assert.deepEqual(buildDailyTrend({ range: { startDate: "2026-12-24", endDate: "2026-12-23" } }), []);
  assert.deepEqual(buildDailyTrend({ range, metric: "users" }), []);
});
