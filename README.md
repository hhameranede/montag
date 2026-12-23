# OrgaRank

**Organic Search Intelligence**

OrgaRank is an independent SEO SaaS platform focused on turning a customer's own authorized organic-search data into explainable opportunities and practical next steps.

## Product direction

The first release focuses on Google Search Console: search performance, query and page analysis, CTR opportunities, changes over time, and evidence-backed recommendations. The product will expand into a broader SEO intelligence workspace over time.

OrgaRank is not a browser automation, scraping, or general website-crawling product. Do not present sample values as customer metrics or claim competitor keyword volumes and rankings without a licensed, verified source.

## Production architecture

- **Website and request entry point:** one Cloudflare Worker (orgarank) serving the Vite-built static assets.
- **Frontend:** React 19 + TypeScript 7 + Vite 8.
- **Worker configuration:** wrangler.jsonc; entry point worker.js; built assets from dist/.
- **Future API/data layer:** Worker routes, Cloudflare D1 with tenant-aware boundaries, and Queues/Cron for background ingestion.
- **Secrets:** Cloudflare Worker secrets only. OAuth credentials must never be exposed to the browser.

Cloudflare Pages is not used. Do not create a Pages project for this repository.

## Local development

Requirements: Node.js 22.12 or newer and npm.

- Install: npm install
- Frontend dev server: npm run dev
- Build and typecheck: npm run check
- Local Worker after build: npx wrangler dev
- Deploy (authenticated Wrangler session): npx wrangler deploy

## Product status

The public site contains an illustrative product dashboard. Its sample values are explicitly marked and are not live Search Console data. Customer accounts, OAuth, Google Search Console ingestion, D1 persistence, and production API functionality are separate milestones and are not yet implemented.

## Project links

- Website: https://orgarank.tech
- Repository: https://github.com/hhameranede/montag
- Canonical project hub: OrgaRank — Organic Search Intelligence in the connected Notion workspace.
