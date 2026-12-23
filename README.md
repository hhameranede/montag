# OrgaRank

**Organic Search Intelligence**

OrgaRank is an independent SEO SaaS platform that turns a customer's own authorized Google Search Console and Google Analytics 4 data into explainable search insights and practical next steps.

## Product direction

The first release is focused on first-party search intelligence:
- Search Console clicks, impressions, CTR, average position, query and page analysis.
- GA4 sessions, users, engagement and conversions for a selected property.
- Evidence-backed opportunities with source metrics and date ranges.

OrgaRank is not a browser automation, scraping, or general website-crawling product. Sample values in the public landing-page dashboard are illustrative only and must never be presented as customer metrics. Do not claim competitor keyword volumes or rankings without a licensed, verified source.

## Production architecture

- **Website and API:** one Cloudflare Worker named `orgarank`, serving Vite-built static assets and same-origin API routes.
- **Frontend:** React 19 + TypeScript + Vite.
- **Data store:** Cloudflare D1 database `orgarank-production`.
- **Authentication:** Google OpenID Connect identity-only consent (`openid email profile`); opaque hashed sessions and per-user workspaces.
- **Google data connection:** separate, optional OAuth consent for read-only Search Console and Analytics scopes. It is not required to create an OrgaRank account.
- **Token security:** Google access/refresh tokens are encrypted server-side with AES-256-GCM using `GOOGLE_TOKEN_ENCRYPTION_KEY`; no tokens are exposed to the browser.
- **Hosting:** Cloudflare Workers with the `ASSETS` binding. Cloudflare Pages is not used.
- **Background ingestion:** not part of the current first-release implementation.

## Local development

Requirements: Node.js 22.12 or newer and npm.

```sh
npm install
npm test
npm run check
npx wrangler dev
```

## Product status

- Production Worker and D1 are provisioned; the current production deployment and OAuth runtime secret inventory are tracked in the canonical OrgaRank Notion project page.
- Account/workspace authentication and the combined Search Console + GA4 data integration are implemented.
- The public landing-page dashboard is still an illustrative preview. The authenticated workspace supports Search Console and GA4 summary metrics plus top query/page breakdowns; full reporting, filtering, history, property matching, opportunity workflows, and onboarding polish remain launch work.
- Google OAuth is currently subject to the Google Cloud consent-screen publishing/verification state. Identity sign-in must remain separate from the optional sensitive analytics scopes.
- The public OAuth connection must not be described as fully available until an outside-tester account completes the end-to-end consent, property discovery, and report flow.

See `docs/ACCOUNT_FOUNDATION.md` for the authentication and Google data connection design.
