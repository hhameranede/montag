# OrgaRank plan entitlements

## Adopted commercial pricing — 24 December 2026

| Plan | Monthly | Annual | Annual equivalent |
|---|---:|---:|---:|
| Free | $0 | $0 | $0 |
| Developer | $9.99/month | $99/year | $8.25/month |
| Pro | $19.99/month | $199/year | $16.58/month |

These are the adopted public price points. They do not change the server-enforced capability limits below. Paddle catalog prices, annual/monthly price IDs, checkout availability, tax settings, webhook configuration, and production billing activation remain separate setup and verification steps; do not represent checkout as live until those are configured and tested.

Required server configuration names: `PADDLE_API_KEY`, `PADDLE_PRICE_DEVELOPER_MONTHLY`, `PADDLE_PRICE_DEVELOPER_ANNUAL`, `PADDLE_PRICE_PRO_MONTHLY`, `PADDLE_PRICE_PRO_ANNUAL`, and `PADDLE_WEBHOOK_SECRET`. The price IDs must be four distinct recurring Paddle prices tied to the OrgaRank product.

This document describes the server-enforced Free, Developer and Pro capability tiers and adopted commercial pricing. The isolated Paddle integration implements monthly and annual checkout paths, but checkout remains unavailable until the Paddle catalog, all four price IDs, API credentials, webhook destination/secret, and production verification are completed.

## Plan matrix

| Capability | Free | Developer | Pro |
|---|---:|---:|---:|
| Maximum report window | 487 days (up to 16 months) | 487 days (up to 16 months) | 487 days (up to 16 months) |
| Search query rows returned to the app | 25 | 1,000 | 25,000 |
| Page rows returned to the app | 100 | 1,000 | 25,000 |
| Query-to-page rows used for overlap analysis | Not available | 5,000 | 25,000 |
| Report refreshes per UTC month | 30 | 300 | 2,000 |
| Google URL inspections per UTC month | 0 | 25 (single URL or audit samples) | 500, including bulk batches of up to 20 URLs |
| Technical SEO audits per UTC month | 0 | 5 (up to 10 sampled URLs) | 30 (up to 20 sampled URLs) |
| Core SEO opportunities | Yes | Yes | Yes |
| Keyword cannibalization | — | Yes | Yes |
| Content decay monitor | — | Yes | Yes |
| Search query decline monitor | — | Yes | Yes |
| CSV export | — | Yes | Yes |
| Search intent grouping | — | — | Yes |
| Country and device breakdown | — | — | Yes |
| Sitemap health and indexability audit | — | Yes | Yes |
| Bulk URL Inspection (up to 20 per batch) | — | — | Yes |

## Enforcement

- Every account receives `users.plan = 'free'` by default through migration `0005_plan_entitlements.sql`.
- The server resolves entitlements from the persisted plan; the browser cannot select or change a plan.
- Report date range, returned row limits, optional Google API dimensions, advanced analysis, URL Inspection, and sitemap audit access are enforced by the Worker.
- Monthly report refresh, URL Inspection, and technical audit counters use `plan_usage`, keyed by a one-way SHA-256 digest of the stable Google subject, feature, and UTC month start. The raw Google subject is not stored in this ledger. Counter increments use one conditional SQLite upsert with `RETURNING`, so concurrent requests cannot exceed the configured limit.
- URL Inspection consumes quota only after the URL and authorized Search Console property pass local validation, immediately before the Google API request. Technical audits consume one audit allowance after property authorization; each sampled URL inspection also consumes the normal URL Inspection allowance.
- Report quota is consumed after date and property authorization checks, before Google API work.
- `GET /api/google/usage` exposes the current plan and monthly report, URL Inspection, and technical audit usage without revealing any billing credentials.
- When an account is deleted, its quota counters are retained against the pseudonymous identity digest for up to 24 months so deleting and recreating an account does not immediately reset monthly allowances. The scheduled Worker removes expired deleted-account counters and active-account usage rows older than 24 months.

## Paid-plan provisioning status

Developer and Pro feature definitions are implemented, but subscription checkout, payment verification, renewal, cancellation, grace periods, and automated paid-plan assignment are not implemented here. Do not add a client-side plan switch or accept a plan value from a browser request. A future billing integration must grant plans only after provider-side signature verification and idempotent entitlement reconciliation.

## Release gate

Migration 0005 must be applied to the correct D1 database before deploying a Worker that reads `users.plan` or `plan_usage`. Keep merge, D1 migration, and Production Worker deployment as separate approval gates. The current work is an unmerged PR and must not be treated as live Production behavior.

## Technical audit scope

- The audit uses the Google Search Console Sitemaps API for submitted sitemap status and the Google URL Inspection API for a bounded sample of URLs from the selected report.
- Developer audits inspect up to 10 sampled URLs; Pro audits inspect up to 20. Every inspected URL also consumes the plan's normal monthly URL Inspection allowance.
- It does not fetch page HTML, follow user-supplied redirects, crawl arbitrary URLs, or claim full-site coverage. Robots, indexing directives, Google fetch state and canonical differences are reported only when Google exposes them in URL Inspection results.
- Findings are evidence-based review signals. The audit does not change pages, submit sitemaps, request indexing, or modify Search Console properties.

## Product integrity notes

- Search intent grouping is transparent keyword-rule classification, not a machine-learning model or a definitive statement of user intent.
- Country/device segments use the connected account's own Search Console data.
- All plans share the same 487-day maximum report window so users can inspect the full historical period Google Search Console makes available. Google may return less data depending on property and data availability.
- Paid plans monetize higher row limits, monthly refresh allowances, and advanced diagnostics—not access to basic historical date ranges.
- Client-side CSV buttons are convenience UI. The server-side row limits and feature gates are the actual enforcement boundary.
