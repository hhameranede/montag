import test from "node:test";
import assert from "node:assert/strict";
import { getGoogleSetupState } from "../src/lib/google-setup-state.js";

test("Google setup is disconnected when no connection is available", () => {
  assert.equal(getGoogleSetupState(null), "disconnected");
  assert.equal(getGoogleSetupState({ connected: false }), "disconnected");
});

test("Google setup guides users when both properties are missing", () => {
  assert.equal(getGoogleSetupState({
    connected: true,
    searchConsoleProperties: [],
    analyticsProperties: [],
  }), "missing_both");
});

test("Google setup identifies a missing Search Console property", () => {
  assert.equal(getGoogleSetupState({
    connected: true,
    searchConsoleProperties: [],
    analyticsProperties: [{ propertyId: "123" }],
  }), "missing_search_console");
});

test("Google setup identifies a missing GA4 property", () => {
  assert.equal(getGoogleSetupState({
    connected: true,
    searchConsoleProperties: [{ propertyId: "https://example.com/" }],
    analyticsProperties: [],
  }), "missing_analytics");
});

test("Google setup is ready only when both Google properties are available", () => {
  assert.equal(getGoogleSetupState({
    connected: true,
    searchConsoleProperties: [{ propertyId: "https://example.com/" }],
    analyticsProperties: [{ propertyId: "123" }],
  }), "ready");
});

test("Malformed property collections are treated as missing, not as ready", () => {
  assert.equal(getGoogleSetupState({
    connected: true,
    searchConsoleProperties: null,
    analyticsProperties: "123",
  }), "missing_both");
});
