import { handleAuthRequest } from "./server/auth.js";
import { handleAccountDeletionRequest } from "./server/account-deletion.js";
import { handleWorkspaceToolsRequest } from "./server/workspace-tools.js";
import { handleAgencySuiteRequest } from "./server/agency-suite.js";
import { handleBillingRequest } from "./server/billing.js";
import { handlePaddleBillingRequest } from "./server/paddle-billing.js";
import { handlePhase6LabRequest } from "./server/phase6-lab.js";
import { handleEmailDigestRequest } from "./server/email-digest.js";
import { handleMcpRequest } from "./server/mcp-server.js";
import { handleEnterpriseSuiteRequest } from "./server/enterprise-suite.js";

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
};

function withHeaders(response, extra = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async scheduled(_controller, env) {
    if (!env.DB) return;
    const now = new Date().toISOString();
    const nowMs = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM free_grant_claims WHERE retention_expires_at IS NOT NULL AND retention_expires_at <= ?").bind(now),
      env.DB.prepare("DELETE FROM plan_usage WHERE retention_expires_at IS NOT NULL AND retention_expires_at <= ?").bind(now),
      env.DB.prepare("DELETE FROM plan_usage WHERE retention_expires_at IS NULL AND period_start < date('now', '-24 months')"),
      env.DB.prepare("DELETE FROM oauth_login_states WHERE expires_at <= ?").bind(nowMs),
      env.DB.prepare("DELETE FROM oauth_start_rate_limits WHERE window_start <= ?").bind(nowMs - 24 * 60 * 60 * 1000),
      env.DB.prepare("DELETE FROM shared_reports WHERE expires_at <= ?").bind(now),
    ]);
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/healthz") {
      return Response.json(
        { service: "orgarank", status: "ok", runtime: "cloudflare-workers" },
        { headers: SECURITY_HEADERS },
      );
    }

    const deletionResponse = await handleAccountDeletionRequest(request, env);
    if (deletionResponse) return withHeaders(deletionResponse);

    const authResponse = await handleAuthRequest(request, env);
    if (authResponse) return withHeaders(authResponse);

    const toolsResponse = await handleWorkspaceToolsRequest(request, env);
    if (toolsResponse) return withHeaders(toolsResponse);

    const agencyResponse = await handleAgencySuiteRequest(request, env);
    if (agencyResponse) return withHeaders(agencyResponse);

    const phase6Response = await handlePhase6LabRequest(request, env);
    if (phase6Response) return withHeaders(phase6Response);

    const emailDigestResponse = await handleEmailDigestRequest(request, env);
    if (emailDigestResponse) return withHeaders(emailDigestResponse);

    const mcpResponse = await handleMcpRequest(request, env);
    if (mcpResponse) return withHeaders(mcpResponse);

    const enterpriseResponse = await handleEnterpriseSuiteRequest(request, env);
    if (enterpriseResponse) return withHeaders(enterpriseResponse);

    const paddleResponse = await handlePaddleBillingRequest(request, env);
    if (paddleResponse) return withHeaders(paddleResponse);

    const billingResponse = await handleBillingRequest(request, env);
    if (billingResponse) return withHeaders(billingResponse);

    if (url.pathname.startsWith("/api/")) {
      return Response.json(
        { error: "not_found", message: "The requested API route does not exist." },
        { status: 404, headers: SECURITY_HEADERS },
      );
    }

    if (!env.ASSETS) {
      return new Response("OrgaRank assets binding is not configured.", {
        status: 503,
        headers: SECURITY_HEADERS,
      });
    }

    const response = await env.ASSETS.fetch(request);
    const isHashedAsset = url.pathname.startsWith("/assets/");
    const cacheControl = isHashedAsset
      ? "public, max-age=31536000, immutable"
      : url.pathname === "/" || url.pathname.endsWith(".html")
        ? "no-cache"
        : "public, max-age=3600";

    return withHeaders(response, { "Cache-Control": cacheControl });
  },
};
