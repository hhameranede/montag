import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateSeoActionDelta,
  findSeoTargetMetrics,
  normalizeSeoTarget,
  validateSeoActionAfterWindow,
  validateSeoActionBaseline,
} from "../src/lib/seo-action-log.js";

const metrics = { clicks: 20, impressions: 1000, ctr: 0.02, position: 7.5 };

test("query targets match case-insensitively and normalize repeated whitespace", () => {
  const found = findSeoTargetMetrics({
    kind: "query",
    target: "  Technical   SEO checklist ",
    queries: [{ name: "technical seo checklist", ...metrics }],
  });
  assert.deepEqual(found, metrics);
});

test("page targets normalize host casing and trailing slash without fuzzy matching", () => {
  assert.equal(
    normalizeSeoTarget("page", "https://EXAMPLE.com/guides/seo/"),
    "https://example.com/guides/seo",
  );
  assert.deepEqual(findSeoTargetMetrics({
    kind: "page",
    target: "https://example.com/guides/seo/",
    pages: [{ name: "https://example.com/guides/seo", ...metrics }],
  }), metrics);
  assert.equal(findSeoTargetMetrics({
    kind: "page",
    target: "https://example.com/guides/seo",
    pages: [{ name: "https://example.com/guides/seo-2026", ...metrics }],
  }), null);
});

test("missing targets remain missing instead of being represented as zero metrics", () => {
  assert.equal(findSeoTargetMetrics({
    kind: "query",
    target: "not in bounded report rows",
    queries: [],
  }), null);
});

test("baseline must be a valid report window ending before the change date", () => {
  assert.deepEqual(validateSeoActionBaseline({
    changeDate: "2026-12-25",
    range: { startDate: "2026-11-27", endDate: "2026-12-24" },
  }), { valid: true });
  assert.equal(validateSeoActionBaseline({
    changeDate: "2026-12-25",
    range: { startDate: "2026-12-01", endDate: "2026-12-25" },
  }).reason, "baseline_must_end_before_change");
  assert.equal(validateSeoActionBaseline({
    changeDate: "2026-12-25",
    range: { startDate: "2026-12-23", endDate: "2026-12-24" },
  }).reason, "baseline_window_too_short");
});

test("after measurement requires the same property and a complete post-change window", () => {
  const base = {
    changeDate: "2026-12-25",
    range: { startDate: "2026-12-26", endDate: "2026-12-28" },
    sourceProperty: "sc-domain:example.com",
    currentProperty: "sc-domain:example.com",
    now: new Date("2026-12-30T12:00:00Z"),
  };
  assert.deepEqual(validateSeoActionAfterWindow(base), { eligible: true, days: 3 });
  assert.equal(validateSeoActionAfterWindow({ ...base, currentProperty: "sc-domain:other.com" }).reason, "different_property");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-25", endDate: "2026-12-28" } }).reason, "after_window_must_start_after_change");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-27", endDate: "2026-12-28" } }).reason, "after_window_too_short");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-26", endDate: "2026-12-30" } }).reason, "after_window_not_complete");
});

test("target-level change deltas compare clicks, impressions, CTR and ranking position", () => {
  const delta = calculateSeoActionDelta(
    { clicks: 20, impressions: 1000, ctr: 0.02, position: 7.5 },
    { clicks: 30, impressions: 1200, ctr: 0.025, position: 5.2 },
  );
  assert.equal(delta.clicks, 10);
  assert.equal(delta.clicksPercent, 0.5);
  assert.equal(delta.impressions, 200);
  assert.equal(delta.ctrPoints, 0.5);
  assert.equal(delta.position, -2.3);
});
