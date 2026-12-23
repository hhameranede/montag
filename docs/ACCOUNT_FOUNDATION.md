# OrgaRank account foundation

This change introduces the first server-side account and workspace foundation. It does not create or migrate a Cloudflare database, set secrets, or deploy the Worker.

## Authentication design

- Google OpenID Connect is used for account identity only: openid, email, profile.
- Google Search Console access is a separate, later consent step. Do not request the Search Console scope during sign-in.
- The OAuth authorization-code flow uses state bound to a short-lived HttpOnly browser cookie, nonce, PKCE (S256), a one-time state record, and server-side ID-token signature/claim verification against Google's JWKS.
- The stable Google sub claim is the identity key; email is a mutable profile attribute.
- Session tokens are opaque, stored only as SHA-256 hashes, and delivered in a __Host- Secure, HttpOnly, SameSite=Lax cookie.
- First sign-in creates one personal workspace and an owner membership.
- No Google access/refresh token is stored by this M1 account flow.

## Cloudflare setup — requires an explicit production change window

1. Create a dedicated D1 database named orgarank-production in the OrgaRank Cloudflare account.
2. Add its returned database ID to wrangler.jsonc as binding DB and keep the migration directory at migrations/.
3. Review and apply migrations/0001_accounts_workspaces.sql to the intended D1 database.
4. In Google Cloud Console, create a Web application OAuth client. Add the authorized JavaScript origin https://orgarank.tech and exact redirect URI https://orgarank.tech/api/auth/google/callback.
5. Add GOOGLE_REDIRECT_URI=https://orgarank.tech/api/auth/google/callback as a non-secret Worker variable, and set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as Worker secrets.
6. Deploy the Worker only after the migration, OAuth client, secrets, and callback have been independently reviewed and the owner explicitly approves that specific deployment.

Do not paste OAuth secrets into GitHub, source files, chat, or this document. Use wrangler secret put through an authenticated, approved operator session.

## Local checks

- npm test runs deterministic security-helper tests using Node's built-in test runner.
- npm run check runs TypeScript validation and the Vite production build.
- The CI Wrangler dry run validates Worker bundling. It does not prove Google OAuth or D1 integration works against a real provider/database.

## Not yet implemented

- Email/password signup, password reset, email verification, and account recovery.
- Search Console consent, token encryption/storage, property discovery, and Search Analytics ingestion.
- Workspace switching/invitations, billing, and account deletion.
