export type PaidPlanIntent = "developer" | "pro";

export const PENDING_PLAN_INTENT_KEY: string;

export function normalizePlanIntent(value: string | null | undefined): PaidPlanIntent | null;

export function rememberPlanIntentFromSearch(
  search: string,
  storage: Pick<Storage, "getItem" | "setItem">,
): PaidPlanIntent | null;

export function clearPlanIntent(
  storage: Pick<Storage, "removeItem">,
): void;
