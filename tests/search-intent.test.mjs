import test from "node:test";
import assert from "node:assert/strict";
import { classifySearchIntent } from "../server/search-intent.js";

test("classifies query intent using transparent keyword rules", () => {
  const groups = classifySearchIntent([
    { name: "how to improve organic traffic", clicks: 10, impressions: 100, position: 4 },
    { name: "best SEO tools comparison", clicks: 5, impressions: 80, position: 7 },
    { name: "buy SEO audit", clicks: 2, impressions: 20, position: 2 },
    { name: "orgarank login", clicks: 1, impressions: 10, position: 1 },
    { name: "long tail phrase", clicks: 0, impressions: 5, position: 20 },
  ]);
  assert.deepEqual(groups.map((item) => item.intent).sort(), ["commercial", "informational", "navigational", "transactional", "unknown"]);
  assert.equal(groups.find((item) => item.intent === "informational").queryCount, 1);
  assert.equal(groups.find((item) => item.intent === "commercial").impressions, 80);
});

test("ignores malformed rows and caps examples per intent", () => {
  const groups = classifySearchIntent([
    null,
    { name: "", clicks: 3, impressions: 5 },
    ...Array.from({ length: 8 }, (_, index) => ({ name: `how to seo ${index}`, clicks: 1, impressions: 10, position: 5 })),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].queryCount, 8);
  assert.equal(groups[0].examples.length, 5);
});
