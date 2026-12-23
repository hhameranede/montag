# OrgaRank

**Organic Search Intelligence**

OrgaRank is an independent SEO SaaS platform focused on turning a customer's own authorized organic-search data into explainable opportunities and practical next steps.

## Product direction

The first release focuses on Google Search Console: search performance, query and page analysis, CTR opportunities, changes over time, and evidence-backed recommendations. The product will expand into a broader SEO intelligence workspace over time.

OrgaRank is not a browser automation, scraping, or general website-crawling product. Do not present sample values as customer metrics or claim competitor keyword volumes and rankings without a licensed, verified source.

## Production architecture

- **Website and request entry point:** one Cloudflare Worker (orgarank) serving the Vite-built static assets and same-origin API routes.
- **Frontend:** React 19 + TypeScript 7 + Vite 8.
- **Worker configuration:** wrangler.jsonc; entry point worker.js; built assets from dist/.
- **Data store:** dedicated OrgaRank Cloudflare D1 database, to be provisioned and bound after explicit approval.
- **Authentication:** server-side Google OpenID Connect; opaque hashed sessions; tenant-aware workspaces.
- **Background ingestion (later):** Cloudflare Queues and Cron Triggers.
- **Secrets:** Cloudflare Worker secrets only. OAuth credentials and tokens must never be exposed to the browser.

Cloudflare Pages is not used. Do not create a Pages project for this repository.

## Local development

Requirements: Node.js 22.12 or newer and npm.

- Install: npm install
- Frontend dev server: npm run dev
- Security helper tests: npm test
- Build and typecheck: npm run check
- Local Worker after build: npx wrangler dev

## Product status

The public site contains an illustrative product dashboard. Its sample values are explicitly marked and are not live Search Console data. The account/workspace code and first D1 migration are in the current implementation branch. A production D1 database, Google OAuth client/secrets, Search Console connection, data ingestion, and live SEO analytics are not yet configured or deployed.

See docs/ACCOUNT_FOUNDATION.md before provisioning the D1 database or Google OAuth client.
