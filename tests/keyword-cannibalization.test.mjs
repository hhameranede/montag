import test from "node:test";
import assert from "node:assert/strict";
import { detectKeywordCannibalization } from "../server/keyword-cannibalization.js";

test("flags a query when multiple pages receive meaningful impression share", () => {
  const [item] = detectKeywordCannibalization([
    { keys: ["best coffee", "https://example.com/coffee"], clicks: 50, impressions: 600, position: 4 },
    { keys: ["best coffee", "https://example.com/best-coffee"], clicks: 35, impressions: 400, position: 6 },
  ]);
  assert.equal(item.query, "best coffee");
  assert.equal(item.pageCount, 2);
  assert.equal(item.signal, "stronger");
  assert.equal(item.totalImpressions, 1000);
  assert.equal(item.pages[0].url, "https://example.com/coffee");
});

test("does not flag low-volume or single-page queries", () => {
  const items = detectKeywordCannibalization([
    { keys: ["small query", "https://example.com/a"], impressions: 30, clicks: 2, position: 8 },
    { keys: ["small query", "https://example.com/b"], impressions: 25, clicks: 1, position: 9 },
    { keys: ["one page", "https://example.com/a"], impressions: 500, clicks: 30, position: 5 },
  ]);
  assert.deepEqual(items, []);
});

test("normalizes URL fragments and trailing slashes before counting pages", () => {
  const items = detectKeywordCannibalization([
    { keys: ["same intent", "https://example.com/guide/#section"], impressions: 120, clicks: 8, position: 5 },
    { keys: ["same intent", "https://example.com/guide/"], impressions: 100, clicks: 6, position: 6 },
  ]);
  assert.equal(items.length, 0);
});

test("classifies weak secondary appearances as review and sorts deterministically", () => {
  const items = detectKeywordCannibalization([
    { keys: ["review query", "https://example.com/main"], impressions: 900, clicks: 50, position: 4 },
    { keys: ["review query", "https://example.com/secondary"], impressions: 100, clicks: 4, position: 12 },
    { keys: ["strong query", "https://example.com/a"], impressions: 500, clicks: 30, position: 5 },
    { keys: ["strong query", "https://example.com/b"], impressions: 500, clicks: 25, position: 6 },
  ]);
  assert.equal(items[0].query, "strong query");
  assert.equal(items[0].signal, "stronger");
  assert.equal(items[1].signal, "review");
});
