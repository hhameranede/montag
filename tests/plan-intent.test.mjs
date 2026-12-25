import test from "node:test";
import assert from "node:assert/strict";
import {
  clearPlanIntent,
  normalizePlanIntent,
  PENDING_PLAN_INTENT_KEY,
  rememberPlanIntentFromSearch,
} from "../src/lib/plan-intent.js";

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("only supported paid plans are accepted as plan intent", () => {
  assert.equal(normalizePlanIntent("developer"), "developer");
  assert.equal(normalizePlanIntent("pro"), "pro");
  assert.equal(normalizePlanIntent("free"), null);
  assert.equal(normalizePlanIntent("enterprise"), null);
  assert.equal(normalizePlanIntent(null), null);
});

test("pricing plan intent survives the Google sign-in redirect in session storage", () => {
  const storage = createStorage();
  assert.equal(rememberPlanIntentFromSearch("?plan=developer", storage), "developer");
  assert.equal(rememberPlanIntentFromSearch("", storage), "developer");
  assert.equal(storage.getItem(PENDING_PLAN_INTENT_KEY), "developer");
});

test("invalid query values cannot overwrite a previously selected paid plan", () => {
  const storage = createStorage({ [PENDING_PLAN_INTENT_KEY]: "pro" });
  assert.equal(rememberPlanIntentFromSearch("?plan=admin", storage), "pro");
  assert.equal(storage.getItem(PENDING_PLAN_INTENT_KEY), "pro");
});

test("pending plan intent can be cleared after sign-in", () => {
  const storage = createStorage({ [PENDING_PLAN_INTENT_KEY]: "developer" });
  clearPlanIntent(storage);
  assert.equal(storage.getItem(PENDING_PLAN_INTENT_KEY), null);
});
