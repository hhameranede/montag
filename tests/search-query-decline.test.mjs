import test from "node:test";
import assert from "node:assert/strict";
import { detectSearchQueryDeclines } from "../server/search-query-decline.js";

test("detects query impressions and click declines with period evidence", () => {
  const [item] = detectSearchQueryDeclines(
    [{ keys: ["organic gardening"], clicks: 20, impressions: 400, position: 11 }],
    [{ keys: ["organic gardening"], clicks: 60, impressions: 900, position: 6 }],
  );
  assert.equal(item.signal, "stronger");
  assert.equal(item.previous.impressions, 900);
  assert.equal(item.current.impressions, 400);
  assert.equal(item.changes.impressionsPercent, -5 / 9);
  assert.match(item.reason, /Impressions fell/);
});

test("does not flag queries below the baseline or with only small changes", () => {
  const items = detectSearchQueryDeclines(
    [
      { keys: ["small query"], clicks: 18, impressions: 80, position: 5 },
      { keys: ["stable query"], clicks: 80, impressions: 900, position: 6 },
    ],
    [
      { keys: ["small query"], clicks: 20, impressions: 120, position: 4 },
      { keys: ["stable query"], clicks: 100, impressions: 1000, position: 5 },
    ],
  );
  assert.deepEqual(items, []);
});

test("does not infer zero performance for queries missing from bounded results", () => {
  const items = detectSearchQueryDeclines(
    [{ keys: ["visible query"], clicks: 40, impressions: 500, position: 5 }],
    [
      { keys: ["visible query"], clicks: 45, impressions: 600, position: 5 },
      { keys: ["omitted query"], clicks: 70, impressions: 900, position: 4 },
    ],
  );
  assert.deepEqual(items, []);
});

test("detects query ranking deterioration while impressions stay above minimum", () => {
  const [item] = detectSearchQueryDeclines(
    [{ keys: ["ranking query"], clicks: 25, impressions: 700, position: 13 }],
    [{ keys: ["ranking query"], clicks: 30, impressions: 750, position: 8 }],
  );
  assert.equal(item.signal, "review");
  assert.equal(item.changes.positionDelta, 5);
  assert.match(item.reason, /Average position worsened/);
});
