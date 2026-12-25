export const PENDING_PLAN_INTENT_KEY = "orgarank-pending-plan";

export function normalizePlanIntent(value) {
  return value === "developer" || value === "pro" ? value : null;
}

export function rememberPlanIntentFromSearch(search, storage) {
  const requestedPlan = normalizePlanIntent(new URLSearchParams(search).get("plan"));
  if (requestedPlan) storage.setItem(PENDING_PLAN_INTENT_KEY, requestedPlan);
  return normalizePlanIntent(storage.getItem(PENDING_PLAN_INTENT_KEY));
}

export function clearPlanIntent(storage) {
  storage.removeItem(PENDING_PLAN_INTENT_KEY);
}
