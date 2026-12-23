import test from "node:test";
import assert from "node:assert/strict";
import { detectSearchPerformanceDeclines } from "../server/search-performance-decline.js";

test("detects a meaningful drop in clicks and impressions with period evidence", () => {
  const [item] = detectSearchPerformanceDeclines(
    [{ keys: ["https://example.com/guide"], clicks: 40, impressions: 500, position: 9 }],
    [{ keys: ["https://example.com/guide"], clicks: 100, impressions: 1000, position: 5 }],
  );
  assert.equal(item.signal, "stronger");
  assert.equal(item.previous.impressions, 1000);
  assert.equal(item.current.impressions, 500);
  assert.equal(item.changes.impressionsPercent, -0.5);
  assert.match(item.reason, /Impressions fell/);
});

test("does not flag small declines or pages below the baseline threshold", () => {
  const items = detectSearchPerformanceDeclines(
    [
      { keys: ["https://example.com/small"], clicks: 15, impressions: 90, position: 5 },
      { keys: ["https://example.com/stable"], clicks: 80, impressions: 900, position: 6 },
    ],
    [
      { keys: ["https://example.com/small"], clicks: 20, impressions: 120, position: 4 },
      { keys: ["https://example.com/stable"], clicks: 100, impressions: 1000, position: 5 },
    ],
  );
  assert.deepEqual(items, []);
});

test("does not infer zero traffic for URLs missing from the bounded current dataset", () => {
  const items = detectSearchPerformanceDeclines(
    [{ keys: ["https://example.com/visible"], clicks: 50, impressions: 500, position: 5 }],
    [
      { keys: ["https://example.com/visible"], clicks: 60, impressions: 600, position: 5 },
      { keys: ["https://example.com/omitted"], clicks: 80, impressions: 900, position: 4 },
    ],
  );
  assert.deepEqual(items, []);
});

test("detects position deterioration even when impressions remain relatively stable", () => {
  const [item] = detectSearchPerformanceDeclines(
    [{ keys: ["https://example.com/page"], clicks: 25, impressions: 800, position: 12 }],
    [{ keys: ["https://example.com/page"], clicks: 30, impressions: 900, position: 7 }],
  );
  assert.equal(item.signal, "review");
  assert.equal(item.changes.positionDelta, 5);
  assert.match(item.reason, /Average position worsened/);
});
