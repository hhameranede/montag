import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(
  new URL("../.github/workflows/deploy-production.yml", import.meta.url),
  "utf8",
);
const config = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");

test("production deployment is manual-only and pinned to the exact main SHA", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s*(push|pull_request):/m);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /inputs\.release_sha == github\.sha/);
  assert.match(workflow, /inputs\.confirmation == 'DEPLOY ORG RANK PRODUCTION'/);
  assert.match(workflow, /ref: \$\{\{ inputs\.release_sha \}\}/);
});

test("deployment validates code before uploading Worker secrets and code together", () => {
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /run: npm run check/);
  assert.match(workflow, /wrangler@4 deploy --dry-run/);
  assert.match(workflow, /wrangler@4 deploy --secrets-file/);
  assert.match(workflow, /secrets\.GOOGLE_CLIENT_ID/);
  assert.match(workflow, /secrets\.GOOGLE_CLIENT_SECRET/);
  assert.match(workflow, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(workflow, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  assert.doesNotMatch(workflow, /wrangler d1 migrations apply/);
  assert.doesNotMatch(workflow, /wrangler pages deploy/);
});

test("Worker config keeps the production redirect URI and D1 binding", () => {
  assert.match(config, /"GOOGLE_REDIRECT_URI": "https:\/\/orgarank\.tech\/api\/auth\/google\/callback"/);
  assert.match(config, /"binding": "DB"/);
  assert.match(config, /"database_name": "orgarank-production"/);
});
