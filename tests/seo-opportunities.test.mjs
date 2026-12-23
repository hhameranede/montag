import test from "node:test";
import assert from "node:assert/strict";
import { generateSeoOpportunities } from "../server/seo-opportunities.js";

test("surfaces striking-distance queries with their source evidence", () => {
  const [item] = generateSeoOpportunities({
    queries: [{ name: "running shoes", clicks: 42, impressions: 1200, ctr: 0.035, position: 8.4 }],
    pages: [],
  });
  assert.equal(item.type, "striking_distance");
  assert.equal(item.priority, "high");
  assert.equal(item.target, "running shoes");
  assert.equal(item.evidence.impressions, 1200);
  assert.match(item.reason, /average position between 4 and 20/);
});

test("compares CTR only against the connected property's own CTR", () => {
  const items = generateSeoOpportunities({
    queries: [
      { name: "low ctr", clicks: 10, impressions: 1000, ctr: 0.01, position: 5 },
      { name: "healthy ctr", clicks: 100, impressions: 1000, ctr: 0.1, position: 5 },
    ],
    pages: [],
    overallCtr: 0.05,
  });
  const lowCtr = items.find((item) => item.type === "ctr_review");
  assert.equal(lowCtr.target, "low ctr");
  assert.equal(lowCtr.evidence.propertyCtr, 0.05);
  assert.equal(items.some((item) => item.target === "healthy ctr" && item.type === "ctr_review"), false);
});

test("surfaces pages with meaningful visibility and excludes low-signal rows", () => {
  const items = generateSeoOpportunities({
    queries: [{ name: "tiny query", clicks: 1, impressions: 20, ctr: 0.05, position: 7 }],
    pages: [
      { name: "https://example.com/guide", clicks: 30, impressions: 900, ctr: 0.033, position: 12 },
      { name: "https://example.com/weak", clicks: 2, impressions: 40, ctr: 0.05, position: 8 },
    ],
  });
  assert.deepEqual(items.map((item) => item.target), ["https://example.com/guide"]);
  assert.equal(items[0].type, "page_visibility");
});

test("handles malformed rows and caps output deterministically", () => {
  const items = generateSeoOpportunities({
    queries: [
      null,
      { name: "", impressions: 1000, position: 5, clicks: 20, ctr: 0.02 },
      ...Array.from({ length: 20 }, (_, index) => ({
        name: `query ${index}`, clicks: 20, impressions: 500 + index, ctr: 0.04, position: 9,
      })),
    ],
    pages: [],
  });
  assert.equal(items.length, 12);
  assert.equal(items[0].evidence.impressions, 519);
});
