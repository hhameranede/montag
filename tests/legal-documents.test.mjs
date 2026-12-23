import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const terms = await readFile(new URL("../public/terms.html", import.meta.url), "utf8");
const privacy = await readFile(new URL("../public/privacy.html", import.meta.url), "utf8");

test("Terms describe the implemented self-service account deletion flow", () => {
  assert.match(terms, /delete your account from your signed-in workspace/i);
  assert.match(terms, /shared-workspace ownership transfer requirements/i);
  assert.match(terms, /mailto:support@orgarank\.tech/);
});

test("Privacy and Terms disclose the same free-grant abuse-prevention boundary", () => {
  assert.match(privacy, /one-way SHA-256 hash/i);
  assert.match(privacy, /up to 24 months after account deletion/i);
  assert.match(terms, /one-time free allowance is limited to one claim per Google account identity/i);
});
