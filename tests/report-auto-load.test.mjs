import test from "node:test";
import assert from "node:assert/strict";
import {
  createGoogleReportRequestKey,
  getGooglePropertyId,
  getUnambiguousGooglePropertyId,
  isGooglePropertySelected,
  shouldAutoGenerateGoogleReport,
} from "../src/lib/report-auto-load.js";

const site = { external_id: "sc-domain:example.com", display_name: "example.com" };
const analytics = { propertyId: "123456", displayName: "Example GA4" };

test("Google property IDs accept the API and UI response field names", () => {
  assert.equal(getGooglePropertyId(site), "sc-domain:example.com");
  assert.equal(getGooglePropertyId(analytics), "123456");
  assert.equal(getGooglePropertyId(null), "");
});

test("automatic property selection only happens when exactly one property exists", () => {
  assert.equal(getUnambiguousGooglePropertyId([site]), "sc-domain:example.com");
  assert.equal(getUnambiguousGooglePropertyId([site, { external_id: "sc-domain:other.com" }]), "");
  assert.equal(getUnambiguousGooglePropertyId([]), "");
  assert.equal(getUnambiguousGooglePropertyId(null), "");
});

test("selected properties must belong to the connected account inventory", () => {
  assert.equal(isGooglePropertySelected("sc-domain:example.com", [site]), true);
  assert.equal(isGooglePropertySelected("sc-domain:other.com", [site]), false);
  assert.equal(isGooglePropertySelected("", [site]), false);
});

test("report request key changes when a source or reporting range changes", () => {
  const base = { userId: "user-1", site: site.external_id, property: analytics.propertyId, startDate: "2026-11-27", endDate: "2026-12-24" };
  assert.equal(createGoogleReportRequestKey(base), createGoogleReportRequestKey({ ...base }));
  assert.notEqual(createGoogleReportRequestKey(base), createGoogleReportRequestKey({ ...base, userId: "user-2" }));
  assert.notEqual(createGoogleReportRequestKey(base), createGoogleReportRequestKey({ ...base, property: "999" }));
  assert.notEqual(createGoogleReportRequestKey(base), createGoogleReportRequestKey({ ...base, endDate: "2026-12-25" }));
});

const readyState = {
  authenticated: true,
  googleStatus: { connected: true },
  selectedSite: site.external_id,
  selectedAnalytics: analytics.propertyId,
  searchConsoleProperties: [site],
  analyticsProperties: [analytics],
  remainingRefreshes: 10,
  requestKey: "request-1",
  lastAttemptedKey: "",
  loadedReportKey: "",
  loading: false,
};

test("automatic report generation waits for authenticated Google properties and known quota", () => {
  assert.equal(shouldAutoGenerateGoogleReport(readyState), true);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, authenticated: false }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, googleStatus: { connected: false } }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, remainingRefreshes: undefined }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, remainingRefreshes: 0 }), false);
});

test("automatic report generation never repeats the same request or uses mismatched properties", () => {
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, lastAttemptedKey: "request-1" }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, loadedReportKey: "request-1" }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, loading: true }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, selectedSite: "sc-domain:other.com" }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, analyticsProperties: [] }), false);
  assert.equal(shouldAutoGenerateGoogleReport({ ...readyState, analyticsProperties: [analytics, { propertyId: "999" }] }), true);
});
