import test from "node:test";
import assert from "node:assert/strict";
import { provisionCatalog } from "../scripts/paddle/provision-catalog.mjs";

const CONFIRMATION = "CREATE ORGARANK PADDLE CATALOG";
const product = { id: "pro_01234567890123456789012345", name: "OrgaRank", tax_category: "saas", status: "active" };
const specs = [
  { key: "developer_monthly", name: "Developer Monthly", amount: "999", interval: "month" },
  { key: "developer_annual", name: "Developer Annual", amount: "9900", interval: "year" },
  { key: "pro_monthly", name: "Pro Monthly", amount: "1999", interval: "month" },
  { key: "pro_annual", name: "Pro Annual", amount: "19900", interval: "year" },
];
function makePrice(spec, index) {
  return {
    id: `pri_${String(index + 1).padStart(26, "0")}`,
    product_id: product.id,
    name: spec.name,
    status: "active",
    unit_price: { amount: spec.amount, currency_code: "USD" },
    billing_cycle: { interval: spec.interval, frequency: 1 },
  };
}
function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

test("requires exact confirmation before any Paddle request", async () => {
  let calls = 0;
  await assert.rejects(
    provisionCatalog({ apiKey: "test-key", confirmation: "yes", fetchImpl: async () => { calls += 1; } }),
    /exact confirmation/,
  );
  assert.equal(calls, 0);
});

test("creates one SaaS product and four recurring USD prices", async () => {
  const calls = [];
  let currentProduct = null;
  let currentPrices = [];
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method, path, body: init.body ? JSON.parse(init.body) : null });
    if (path === "/products" && init.method === "GET") return response({ data: currentProduct ? [currentProduct] : [], meta: { pagination: { has_more: false } } });
    if (path === "/products" && init.method === "POST") {
      currentProduct = { ...JSON.parse(init.body), id: product.id, status: "active" };
      return response({ data: currentProduct }, 201);
    }
    if (path === "/prices" && init.method === "GET") return response({ data: currentPrices, meta: { pagination: { has_more: false } } });
    if (path === "/prices" && init.method === "POST") {
      const body = JSON.parse(init.body);
      const spec = specs.find((item) => item.name === body.name);
      const created = makePrice(spec, currentPrices.length);
      currentPrices.push(created);
      return response({ data: created }, 201);
    }
    throw new Error(`Unexpected request: ${init.method} ${path}`);
  };

  const result = await provisionCatalog({ apiKey: "test-key", confirmation: CONFIRMATION, fetchImpl });
  assert.equal(result.environment, "production");
  assert.equal(result.product.id, product.id);
  assert.deepEqual(Object.keys(result.prices), specs.map((item) => item.key));
  assert.equal(calls.filter((call) => call.method === "POST" && call.path === "/products").length, 1);
  assert.equal(calls.filter((call) => call.method === "POST" && call.path === "/prices").length, 4);
  assert.ok(calls.every((call) => call.path === "/products" || call.path === "/prices"));
});

test("is idempotent and reuses the existing matching catalog", async () => {
  const currentPrices = specs.map(makePrice);
  const calls = [];
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method, path });
    if (path === "/products") return response({ data: [product], meta: { pagination: { has_more: false } } });
    if (path === "/prices") return response({ data: currentPrices, meta: { pagination: { has_more: false } } });
    throw new Error("Unexpected request");
  };
  const result = await provisionCatalog({ apiKey: "test-key", confirmation: CONFIRMATION, fetchImpl });
  assert.equal(Object.keys(result.prices).length, 4);
  assert.equal(calls.filter((call) => call.method === "POST").length, 0);
});

test("stops rather than choosing between duplicate OrgaRank products", async () => {
  const fetchImpl = async () => response({ data: [product, { ...product, id: "pro_11234567890123456789012345" }], meta: { pagination: { has_more: false } } });
  await assert.rejects(
    provisionCatalog({ apiKey: "test-key", confirmation: CONFIRMATION, fetchImpl }),
    /multiple OrgaRank products/,
  );
});

test("does not create a price if a named price already has different terms", async () => {
  const wrong = { ...makePrice(specs[0], 0), unit_price: { amount: "1000", currency_code: "USD" } };
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === "/products") return response({ data: [product], meta: { pagination: { has_more: false } } });
    if (path === "/prices") return response({ data: [wrong], meta: { pagination: { has_more: false } } });
    throw new Error("No writes expected for mismatched existing price");
  };
  await assert.rejects(
    provisionCatalog({ apiKey: "test-key", confirmation: CONFIRMATION, fetchImpl }),
    /already exists with a different amount/,
  );
});

test("does not create a duplicate when an archived OrgaRank product exists", async () => {
  let productWrites = 0;
  const fetchImpl = async (url, init) => {
    if (new URL(url).pathname === "/products") {
      if (init.method === "POST") productWrites += 1;
      return response({ data: [{ ...product, status: "archived" }], meta: { pagination: { has_more: false } } });
    }
    throw new Error("Price lookup must not run for an archived product");
  };
  await assert.rejects(
    provisionCatalog({ apiKey: "test-key", confirmation: CONFIRMATION, fetchImpl }),
    /inactive/,
  );
  assert.equal(productWrites, 0);
});

test("does not reuse an archived price or create a replacement with the same terms", async () => {
  const archived = { ...makePrice(specs[0], 0), status: "archived" };
  let priceWrites = 0;
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === "/products") return response({ data: [product], meta: { pagination: { has_more: false } } });
    if (path === "/prices") {
      if (init.method === "POST") priceWrites += 1;
      return response({ data: [archived], meta: { pagination: { has_more: false } } });
    }
    throw new Error("Unexpected request");
  };
  await assert.rejects(
    provisionCatalog({ apiKey: "test-key", confirmation: CONFIRMATION, fetchImpl }),
    /active price matching/,
  );
  assert.equal(priceWrites, 0);
});
