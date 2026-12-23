# OrgaRank

**Organic Search Intelligence**

OrgaRank turns a customer's own organic-search data into explainable opportunities and practical next steps.

## Product boundary

The first release focuses on Google Search Console: search performance, query and page analysis, CTR opportunities, changes over time, and evidence-backed recommendations.

OrgaRank is not a browser automation, scraping, or general website-crawling product. Do not present preview/sample values as customer metrics, and do not claim competitor keyword volumes or rankings without a licensed, verified source.

## Stack

- React 19 + TypeScript 7 + Vite 8
- Cloudflare Pages for the static frontend
- Cloudflare Workers for the API
- Cloudflare D1 for tenant-aware application data
- Cloudflare Queues and scheduled Workers for background ingestion

OAuth, customer accounts, live Search Console ingestion, and the production API are not implemented in this foundation preview.

## Local development

Requirements: Node.js 22.12 or newer and npm.

```bash
npm install
npm run dev
```

## Validation

```bash
npm run check
```

The check command runs TypeScript validation and a production Vite build.

## Project links

- Website domain: https://orgarank.tech
- Repository: https://github.com/hhameranede/montag
- Project hub: OrgaRank — Organic Search Intelligence in the connected Notion workspace

All sample metrics in the landing-page product preview are illustrative only.
