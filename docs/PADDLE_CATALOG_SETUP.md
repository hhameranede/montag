# OrgaRank Paddle Production catalog setup

## Purpose

Provision the OrgaRank SaaS product and the four approved recurring USD prices in Paddle Production. This is separate from checkout activation and Worker deployment.

## GitHub Actions secrets

- `PADDLE_API_KEY`: catalog-provisioning credential used only by the manual `Provision OrgaRank Paddle Catalog` workflow. The current key must never be passed to the application Worker. It should have only the product/price permissions needed for catalog provisioning; avoid granting unrelated write access.
- `PADDLE_RUNTIME_API_KEY`: separate, least-privilege credential for the Worker checkout API. Create this separately in Paddle after confirming the exact required permission for transaction creation. The Production deploy workflow maps this GitHub secret to the Worker runtime binding name `PADDLE_API_KEY`.
- `PADDLE_PRICE_DEVELOPER_MONTHLY`
- `PADDLE_PRICE_DEVELOPER_ANNUAL`
- `PADDLE_PRICE_PRO_MONTHLY`
- `PADDLE_PRICE_PRO_ANNUAL`
- `PADDLE_WEBHOOK_SECRET`: signing secret from the Paddle notification destination.

The four price IDs are identifiers, not API credentials. The webhook secret and API keys are credentials and must remain in GitHub Actions Secrets / Worker Secrets only.

## Catalog values

| Plan | Billing cycle | USD amount |
|---|---|---:|
| Developer | Monthly | $9.99 |
| Developer | Annual | $99.00 |
| Pro | Monthly | $19.99 |
| Pro | Annual | $199.00 |

Product tax category: `saas`. Price tax mode: `account_setting`.

## Safe execution

1. Review and merge the catalog-provisioning PR into `main`.
2. Open Actions → `Provision OrgaRank Paddle Catalog`.
3. Run only on `main`, entering the exact confirmation `CREATE ORGARANK PADDLE CATALOG`.
4. The script checks for an existing OrgaRank product and matching prices first. It reuses exact matches and refuses ambiguous duplicates, mismatched terms, inactive items, or incomplete pagination.
5. Copy the four returned IDs into the matching GitHub Actions secrets above.
6. Create or verify the Paddle notification destination, then store its signing secret as `PADDLE_WEBHOOK_SECRET`.
7. Create a separate least-privilege runtime key and store it as `PADDLE_RUNTIME_API_KEY`.
8. Only after the billing implementation is reviewed and merged should a separately approved Production deployment be run.

The catalog workflow never deploys a Worker. The Production deploy workflow remains manual and requires its existing exact-SHA and typed-confirmation gates. Missing Paddle runtime configuration keeps checkout unavailable.
