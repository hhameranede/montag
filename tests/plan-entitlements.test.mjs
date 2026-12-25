import test from "node:test";
import assert from "node:assert/strict";
import {
  consumeMonthlyQuota,
  getPlanEntitlements,
  readMonthlyQuota,
  utcMonthStart,
  utcNextMonth,
} from "../server/plan-entitlements.js";

function quotaDb(initial = 0) {
  let count = initial;
  return {
    prepare(sql) {
      return { bind(...values) { return {
        first: async () => {
          if (sql.includes("INSERT INTO plan_usage")) {
            assert.match(sql, /ON CONFLICT\(subject_hash, feature, period_start\)/);
            const limit = values[4];
            if (count >= limit) return null;
            count += 1;
            return { usage_count: count };
          }
          return count ? { usage_count: count } : null;
        },
      }; } };
    },
  };
}

test("plan definitions enforce clear Free, Developer and Pro feature boundaries", () => {
  const free = getPlanEntitlements("free");
  const developer = getPlanEntitlements("developer");
  const pro = getPlanEntitlements("pro");
  assert.equal(free.maxReportDays, 487);
  assert.equal(free.features.keywordCannibalization, false);
  assert.equal(free.limits.urlInspectionsPerMonth, 0);
  assert.equal(free.limits.sitemapAuditsPerMonth, 0);
  assert.equal(free.features.technicalSeoAudit, false);
  assert.equal(developer.maxReportDays, 487);
  assert.equal(developer.features.csvExport, true);
  assert.equal(developer.features.searchIntent, false);
  assert.equal(developer.features.technicalSeoAudit, true);
  assert.equal(developer.limits.sitemapAuditsPerMonth, 5);
  assert.equal(pro.maxReportDays, 487);
  assert.equal(pro.features.searchIntent, true);
  assert.equal(pro.features.bulkUrlInspection, true);
  assert.equal(pro.features.technicalSeoAudit, true);
  assert.equal(pro.limits.sitemapAuditsPerMonth, 30);
  assert.equal(developer.features.bulkUrlInspection, false);
  assert.equal(pro.limits.queryRows, 25000);
  assert.equal(getPlanEntitlements("unknown").key, "free");
});

test("UTC monthly quota periods reset at the first day of the next month", () => {
  assert.equal(utcMonthStart("2026-12-23T23:59:00.000Z"), "2026-12-01");
  assert.equal(utcNextMonth("2026-12-23T23:59:00.000Z"), "2027-01-01T00:00:00.000Z");
});

test("monthly quota upsert targets the pseudonymous primary key and refuses requests at the limit", async () => {
  const db = quotaDb();
  const now = new Date("2026-12-23T10:00:00.000Z");
  assert.equal((await consumeMonthlyQuota(db, "user-1", "reports", 2, now)).remaining, 1);
  assert.equal((await consumeMonthlyQuota(db, "user-1", "reports", 2, now)).remaining, 0);
  await assert.rejects(() => consumeMonthlyQuota(db, "user-1", "reports", 2, now), /monthly_quota_exceeded/);
});

test("zero-limit features cannot be consumed and usage reads default to zero", async () => {
  const db = quotaDb();
  await assert.rejects(() => consumeMonthlyQuota(db, "user-1", "url_inspections", 0), /feature_not_in_plan/);
  assert.deepEqual(await readMonthlyQuota(db, "user-1", "url_inspections", 0, new Date("2026-12-23T00:00:00Z")), {
    used: 0, limit: 0, remaining: 0, periodStart: "2026-12-01", resetsAt: "2027-01-01T00:00:00.000Z",
  });
});
