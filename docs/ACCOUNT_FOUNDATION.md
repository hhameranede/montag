# OrgaRank account foundation

This change introduces the first server-side account and workspace foundation. It does not create or migrate a Cloudflare database.

## Authentication design

- Google OpenID Connect establishes account identity only, requesting `openid email profile`. Search Console and Google Analytics 4 access is a separate, optional consent step after the OrgaRank session exists.
- The identity sign-in flow does not request offline access or analytics scopes. The separate Google data connection requests only the read-only scopes `webmasters.readonly` and `analytics.readonly`, with offline access for server-side refresh. No write scopes are requested.
- The OAuth authorization-code flow uses state bound to a short-lived HttpOnly browser cookie, nonce, PKCE (S256), a one-time state record, and server-side ID-token signature/claim verification against Google's JWKS.
- The stable Google sub claim is the identity key; email is a mutable profile attribute.
- Session tokens are opaque, stored only as SHA-256 hashes, and delivered in a __Host- Secure, HttpOnly, SameSite=Lax cookie.
- First sign-in creates one personal workspace with an owner membership.
- Only the optional Google data connection stores access and refresh tokens server-side, encrypted with AES-256-GCM using the Worker secret `GOOGLE_TOKEN_ENCRYPTION_KEY`; identity sign-in does not require this secret and plaintext tokens are never returned to the browser.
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
- Advanced query/page reporting, filters and pagination, historical data ingestion, property-to-site matching, opportunity workflows, and a complete customer-facing analytics dashboard.
- Workspace switching/invitations, billing, and account deletion.


## Public launch OAuth separation — implementation in progress

- Identity-only Google sign-in must be usable independently of Search Console and Analytics consent.
- OAuth state records distinguish `login` from `connect`; the connect state is bound to the authenticated OrgaRank user.
- The Google data callback verifies that the connected Google subject matches the signed-in OrgaRank identity before storing encrypted tokens.
- Migration `0003_separate_google_data_consent.sql` adds the OAuth purpose and user binding. It must be applied to Production D1 before deploying code that reads these columns.
- This implementation remains on its review branch until tests pass and the owner approves the next release steps. No Production migration or deployment is included.


## Account deletion and one-time free grant protection

- Signed-in users can permanently delete their OrgaRank account through `POST /api/auth/delete-account`, protected by an authenticated session, exact same-origin validation, and an explicit typed `DELETE` confirmation.
- Deletion attempts to revoke the Google refresh token, then removes local Google tokens, discovered properties, sessions, account and personal workspace data. Local deletion proceeds even if Google's revocation endpoint is unavailable.
- If the user is the only owner of a shared workspace with other members, deletion is blocked until ownership is transferred; this avoids leaving a shared workspace without an owner.
- Migration `0004_free_grant_claims.sql` creates a separate anti-abuse ledger keyed by a one-way SHA-256 hash of the stable Google subject. Account deletion preserves this minimal record for up to 24 months, so deleting and recreating an account does not renew the one-time free allowance.
- The eligibility marker is surfaced in the authenticated session as `freeGrantEligible`. A future grant service must atomically set `free_grant_claimed_at` when it issues the one-time allowance and refuse issuance when the marker is false. The current application does not yet implement a credit ledger or automated free-credit issuance.
- The retention period and purpose are disclosed in the Privacy Policy and Terms. A daily Cloudflare Cron Trigger removes expired tombstones. The pseudonymous ledger is not used for analytics or advertising.


## Google OAuth start rate limiting — isolated review branch

- Google identity sign-in and authenticated Google data-connection start endpoints share a per-client-IP limit of 20 attempts per fixed 10-minute window.
- The Worker reads Cloudflare's `CF-Connecting-IP` header and stores only a SHA-256 digest with the window start and request count in `oauth_start_rate_limits`; the raw address is not written to this D1 ledger.
- The D1 upsert is atomic. Once the limit is reached, subsequent attempts are rejected with HTTP 429 and `Retry-After`, without creating additional OAuth state rows or incrementing the saturated counter. If the rate-limit store is unavailable, OAuth start fails closed with HTTP 503.
- Migration `0006_oauth_start_rate_limits.sql` creates the ledger and its indexed cleanup column. Buckets become eligible for deletion after 24 hours and are removed by the daily scheduled cleanup.
- The corresponding Privacy Policy disclosure is included in the same review branch. The rate-limit migration and Worker code are not applied to Production; migration and deployment remain separate approval gates.
