# OrgaRank

**Organic Search Intelligence**

OrgaRank is an independent SEO SaaS platform focused on turning customer-authorized organic search data into explainable opportunities and practical next steps.

## Product direction

The first release is centered on Google Search Console data: search performance, query/page analysis, CTR opportunities, changes over time, and actionable recommendations. The product will expand into a broader SEO intelligence workspace over time.

OrgaRank is not a browser automation, scraping, or general website-crawling service. Insights must be grounded in authorized source data; sample values and mock UI must never be presented as live customer metrics.

## Repository status

This repository is the implementation home for the OrgaRank project. Initial foundation work is being developed on an isolated feature branch. See the project hub in Notion for the product scope, architecture decisions, milestones, and operating constraints.

## Planned foundation

- React + TypeScript + Vite frontend
- Cloudflare Pages hosting
- Cloudflare Workers API
- Cloudflare D1 for tenant-aware application data
- Cloudflare Queues and scheduled Workers for ingestion jobs

The backend integrations and OAuth flows are not yet implemented. Do not treat the marketing preview as a functioning connected product.

## Local development

The exact development and validation commands will be documented after the application scaffold is added.
