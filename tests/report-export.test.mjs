import test from "node:test";
import assert from "node:assert/strict";
import { buildCsv } from "../src/lib/report-export.js";

test("quotes CSV cells and escapes embedded quotes, commas and line breaks", () => {
  const csv = buildCsv([{ query: 'best "green", organic\nsearch', clicks: 12 }], [
    { key: "query", label: "Search query" },
    { key: "clicks", label: "Clicks" },
  ]);
  assert.equal(csv, '"Search query","Clicks"\\r\\n"best ""green"", organic\nsearch","12"');
});

test("neutralizes spreadsheet formulas in untrusted text but keeps numeric values numeric", () => {
  const csv = buildCsv([{ query: " =HYPERLINK(\"https://evil.test\")", clicks: -4 }], [
    { key: "query", label: "Query" },
    { key: "clicks", label: "Clicks" },
  ]);
  assert.equal(csv, '"Query","Clicks"\\r\\n"\' =HYPERLINK(""https://evil.test"")","-4"');
});

test("returns a header row for empty datasets", () => {
  assert.equal(buildCsv([], [{ key: "url", label: "Page URL" }]), '"Page URL"');
});

test("escapes formula-like strings with common spreadsheet prefixes", () => {
  const csv = buildCsv([{ a: "=1+1", b: "+SUM(1,2)", c: "@cmd", d: "-cmd" }], [
    { key: "a", label: "A" }, { key: "b", label: "B" },
    { key: "c", label: "C" }, { key: "d", label: "D" },
  ]);
  assert.match(csv, /"'=1\+1","'\+SUM\(1,2\)","'@cmd","'-cmd"/);
});
