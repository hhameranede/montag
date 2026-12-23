import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

test("scheduled cleanup deletes expired OAuth login states using millisecond expiry", async () => {
  let batchStatements = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
      };
    },
    async batch(statements) {
      batchStatements = statements;
      return { success: true };
    },
  };

  const before = Date.now();
  await worker.scheduled({}, { DB: db });
  const after = Date.now();

  const oauthCleanup = batchStatements.find((statement) =>
    statement.sql === "DELETE FROM oauth_login_states WHERE expires_at <= ?"
  );
  assert.ok(oauthCleanup, "scheduled batch must remove expired OAuth state rows");
  assert.equal(oauthCleanup.values.length, 1);
  assert.equal(typeof oauthCleanup.values[0], "number");
  assert.ok(oauthCleanup.values[0] >= before && oauthCleanup.values[0] <= after);
  assert.ok(batchStatements.some((statement) => statement.sql === "DELETE FROM oauth_start_rate_limits WHERE window_start <= ?"));
  const rateLimitCleanup = batchStatements.find((statement) => statement.sql === "DELETE FROM oauth_start_rate_limits WHERE window_start <= ?");
  assert.equal(rateLimitCleanup.values.length, 1);
  assert.equal(typeof rateLimitCleanup.values[0], "number");
  const sharedReportCleanup = batchStatements.find((statement) => statement.sql === "DELETE FROM shared_reports WHERE expires_at <= ?");
  assert.ok(sharedReportCleanup, "scheduled batch must remove expired shared reports");
  assert.equal(sharedReportCleanup.values.length, 1);
  assert.equal(typeof sharedReportCleanup.values[0], "string");
  assert.equal(batchStatements.length, 6);
});

test("scheduled cleanup safely skips when D1 is not configured", async () => {
  await assert.doesNotReject(() => worker.scheduled({}, {}));
});
