const API_ROOT = "https://api.paddle.com";
const CONFIRMATION = "CREATE ORGARANK PADDLE CATALOG";

const PRICE_SPECS = [
  { key: "developer_monthly", name: "Developer Monthly", description: "OrgaRank Developer monthly subscription", amount: "999", interval: "month" },
  { key: "developer_annual", name: "Developer Annual", description: "OrgaRank Developer annual subscription", amount: "9900", interval: "year" },
  { key: "pro_monthly", name: "Pro Monthly", description: "OrgaRank Pro monthly subscription", amount: "1999", interval: "month" },
  { key: "pro_annual", name: "Pro Annual", description: "OrgaRank Pro annual subscription", amount: "19900", interval: "year" },
];

function samePrice(price, spec) {
  return String(price?.unit_price?.amount) === spec.amount
    && price?.unit_price?.currency_code === "USD"
    && price?.billing_cycle?.interval === spec.interval
    && Number(price?.billing_cycle?.frequency) === 1;
}

export async function provisionCatalog({ apiKey, confirmation, fetchImpl = fetch }) {
  if (confirmation !== CONFIRMATION) throw new Error("Live catalog creation blocked: exact confirmation is required.");
  if (typeof apiKey !== "string" || !apiKey.trim()) throw new Error("Missing PADDLE_API_KEY.");

  const request = async (method, path, body) => {
    const response = await fetchImpl(`${API_ROOT}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = payload?.error?.detail || payload?.error?.message || payload?.errors?.[0]?.detail || "Paddle returned an unsuccessful response.";
      throw new Error(`Paddle API ${method} ${path} failed (HTTP ${response.status}): ${detail}`);
    }
    return payload;
  };

  const productPage = await request("GET", "/products?status=active%2Carchived&per_page=200");
  if (productPage?.meta?.pagination?.has_more) {
    throw new Error("Catalog preflight stopped: more than 200 products exist; manual review is required.");
  }
  const matchingProducts = (productPage.data || []).filter((item) => item.name === "OrgaRank");
  if (matchingProducts.length > 1) {
    throw new Error("Catalog preflight stopped: multiple OrgaRank products exist; refusing to choose or create duplicates.");
  }

  let product = matchingProducts[0];
  if (!product) {
    const created = await request("POST", "/products", {
      name: "OrgaRank",
      description: "OrgaRank organic search intelligence subscription plans.",
      type: "standard",
      tax_category: "saas",
      custom_data: { application: "orgarank", managed_by: "orgarank_catalog_provisioner" },
    });
    product = created.data;
  }
  if (!product?.id || product.tax_category !== "saas" || product.status !== "active") {
    throw new Error("Catalog preflight stopped: the OrgaRank product is missing, inactive, or not categorized as SaaS.");
  }

  const pricePage = await request("GET", `/prices?product_id=${encodeURIComponent(product.id)}&status=active%2Carchived&per_page=200`);
  if (pricePage?.meta?.pagination?.has_more) {
    throw new Error("Catalog preflight stopped: more than 200 prices exist for OrgaRank; manual review is required.");
  }
  const existingPrices = pricePage.data || [];
  const prices = {};

  for (const spec of PRICE_SPECS) {
    const named = existingPrices.filter((item) => item.name === spec.name);
    const exact = existingPrices.filter((item) => samePrice(item, spec));
    if (named.length > 0 && exact.length === 0) {
      throw new Error(`Catalog preflight stopped: "${spec.name}" already exists with a different amount or billing cycle.`);
    }
    if (exact.length > 1) {
      throw new Error(`Catalog preflight stopped: multiple matching "${spec.name}" prices exist.`);
    }

    let price = exact[0];
    if (!price) {
      const created = await request("POST", "/prices", {
        product_id: product.id,
        type: "standard",
        name: spec.name,
        description: spec.description,
        tax_mode: "account_setting",
        billing_cycle: { interval: spec.interval, frequency: 1 },
        unit_price: { amount: spec.amount, currency_code: "USD" },
        custom_data: { application: "orgarank", plan: spec.key.split("_")[0], billing_period: spec.key.split("_")[1] },
      });
      price = created.data;
    }
    if (!price?.id || price.status !== "active" || !samePrice(price, spec)) {
      throw new Error(`Paddle did not return an active price matching "${spec.name}".`);
    }
    prices[spec.key] = {
      id: price.id,
      name: price.name,
      amount: String(price.unit_price.amount),
      currency_code: price.unit_price.currency_code,
      interval: price.billing_cycle.interval,
      frequency: price.billing_cycle.frequency,
    };
  }

  return {
    environment: "production",
    product: { id: product.id, name: product.name, tax_category: product.tax_category, status: product.status },
    prices,
    next_steps: [
      "Copy the four price IDs into the matching GitHub Actions secrets.",
      "Create or verify the Paddle notification destination and store its secret as PADDLE_WEBHOOK_SECRET.",
      "Deploy only after the billing PR is reviewed, merged, and separately approved for Production.",
    ],
  };
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const result = await provisionCatalog({
    apiKey: process.env.PADDLE_API_KEY,
    confirmation: process.env.PADDLE_CATALOG_CONFIRMATION,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      "# OrgaRank Paddle production catalog",
      "",
      `Product: ${result.product.name} (${result.product.id})`,
      "",
      "| GitHub Secret | Paddle Price ID | Amount | Cycle |",
      "|---|---|---:|---|",
      ...Object.entries(result.prices).map(([key, price]) => `| PADDLE_PRICE_${key.toUpperCase()} | ${price.id} | $${(Number(price.amount) / 100).toFixed(2)} USD | ${price.interval} |`),
      "",
      "No API key or webhook secret is written to this summary.",
    ];
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  }
}
