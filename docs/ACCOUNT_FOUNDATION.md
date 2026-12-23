# OrgaRank account foundation

This change introduces the first server-side account and workspace foundation. It does not create or migrate a Cloudflare database.

## Authentication design

- Google OpenID Connect establishes account identity and the same authorization-code flow requests read-only access to Search Console and Google Analytics 4: openid, email, profile, webmasters.readonly, and analytics.readonly.
- The Google consent screen is presented during sign-in so the user can approve identity plus both analytics data sources together. No write scopes are requested.
- The OAuth authorization-code flow uses state bound to a short-lived HttpOnly browser cookie, nonce, PKCE (S256), a one-time state record, and server-side ID-token signature/claim verification against Google's JWKS.
- The stable Google sub claim is the identity key; email is a mutable profile attribute.
- Session tokens are opaque, stored only as SHA-256 hashes, and delivered in a __Host- Secure, HttpOnly, SameSite=Lax cookie.
- First sign-in creates one personal workspace with an owner membership.
- Google access and refresh tokens are stored only server-side, encrypted with AES-256-GCM using the Worker secret `GOOGLE_TOKEN_ENCRYPTION_KEY`; plaintext tokens are never returned to the browser.
- The Worker refreshes expired access tokens server-side, discovers Search Console sites and GA4 properties, and retrieves date-range reports from the Search Analytics and GA4 Data APIs. Property IDs are checked against the authenticated user's discovered inventory before report requests.
- Users can revoke the connection from the authenticated workspace; local encrypted credentials and discovered property records are deleted.

## Production Cloudflare setup

- Production D1 database `orgarank-production` is provisioned, its `DB` binding is in `wrangler.jsonc`, and migration `0001_accounts_workspaces.sql` has been applied and verified.
- `GOOGLE_REDIRECT_URI` is a non-secret Worker variable declared in `wrangler.jsonc`: `https://orgarank.tech/api/auth/google/callback`.
- Google OAuth client ID and secret, plus the Cloudflare deployment token and account ID, are supplied to the manual GitHub Actions deployment workflow as repository Actions secrets. Never put their values in source, commits, logs, chat, or this document.
- Required repository Actions secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID`.
- Generate a 32-byte key locally with `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='` and add it directly as the GitHub Actions secret `GOOGLE_TOKEN_ENCRYPTION_KEY`. Never paste its value into chat, source, or logs.
- Enable the Google Search Console API, Google Analytics Admin API, and Google Analytics Data API in the same Google Cloud project as the OAuth client. The app requests only `webmasters.readonly` and `analytics.readonly`.
- The manual workflow is `.github/workflows/deploy-production.yml`. It accepts only an exact current `main` SHA and the literal confirmation `DEPLOY ORG RANK PRODUCTION`; it runs tests, application checks, and a Wrangler dry-run before deploying the Worker and Google OAuth secrets together.
- The workflow does not run D1 migrations. The initial migration is already applied; future migrations require their own reviewed and approved operation.
- A successful workflow run is required before claiming the updated Worker or Google sign-in is live. A workflow file or configured GitHub secret name alone is not proof of a deployment.

## Local checks

- `npm test` runs deterministic security-helper tests using Node's built-in test runner.
- `npm run check` runs TypeScript validation and the Vite production build.
- The CI Wrangler dry run validates Worker bundling. It does not prove Google OAuth or D1 integration works against a real provider/database.

## Not yet implemented

- Email/password signup, password reset, email verification, and account recovery.
- Search Analytics and GA4 Data API report ingestion, property-to-site matching, and dashboard reporting.
- Workspace switching/invitations, billing, and account deletion.
