# OrgaRank

**Organic Search Intelligence**

OrgaRank is an independent SEO SaaS platform focused on turning customer-authorized organic search data into explainable opportunities and practical next steps.

## Product direction

The first release is centered on Google Search Console data: search performance, query/page analysis, CTR opportunities, changes over time, and actionable recommendations. The product will expand into a broader SEO intelligence workspace over time.

OrgaRank is not a browser automation, scraping, or general website-crawling service. Insights must be grounded in authorized source data; sample values and mock UI must never be presented as live customer metrics.

## Repository structure

- \`src/App.tsx\` — responsive public homepage and illustrative product preview
- \`src/index.css\` — visual system and responsive styles
- \`public/robots.txt\` and \`public/sitemap.xml\` — public technical SEO basics
- \`wrangler.toml\` — Cloudflare Pages build output configuration
- \`.github/workflows/ci.yml\` — typecheck and production build verification

## Local development

Requires Node.js 22 or newer.

\`\`\`bash
npm install
npm run dev
\`\`\`

Before opening a pull request:

\`\`\`bash
npm run typecheck
npm run build
\`\`\`

## Current implementation status

The first milestone is a marketing foundation and an illustrative workspace preview. The chart values are sample data and are clearly labelled as illustrative. There is no authentication, live Search Console connection, API, tenant database, or production data integration in this frontend yet.

## Planned platform foundation

- React + TypeScript + Vite frontend
- Cloudflare Pages hosting
- Cloudflare Workers API
- Cloudflare D1 for tenant-aware application data
- Cloudflare Queues and scheduled Workers for ingestion jobs

See the OrgaRank project hub in Notion for the product scope, decisions, milestones, and operating constraints.