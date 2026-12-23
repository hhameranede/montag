import { useEffect, useState } from "react";
import { ArrowIcon, Brand, CheckIcon, GridIcon } from "./Brand";

type AuthState = {
  authenticated: boolean;
  setupRequired?: boolean;
  user?: { id: string; email: string; name: string; picture: string | null };
  workspaces?: Array<{ id: string; name: string; slug: string; role: string }>;
};

export default function AuthPage() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const params = new URLSearchParams(window.location.search);
  const error = params.get("error");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("auth_status_unavailable");
        return response.json() as Promise<AuthState>;
      })
      .then((value) => { if (active) setAuth(value); })
      .catch(() => { if (active) setAuth({ authenticated: false, setupRequired: true }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      window.location.assign("/");
    } finally {
      setSigningOut(false);
    }
  }

  const errorMessages: Record<string, string> = {
    not_configured: "Google sign-in is not configured yet. The account foundation is ready for setup.",
    google_denied: "Google sign-in was cancelled.",
    invalid_state: "This sign-in link expired or was already used. Please try again.",
    invalid_callback: "Google returned an incomplete sign-in response. Please try again.",
    invalid_origin: "This sign-in request came from an unrecognized domain.",
    authentication_failed: "We could not complete sign-in. Please try again.",
  };
  const workspace = auth?.workspaces?.[0];

  return (
    <main className="auth-page">
      <div className="auth-top"><a href="/"><Brand /></a><a className="auth-back" href="/">Back to website <ArrowIcon /></a></div>
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-card-mark"><Brand compact /></div>
        {loading ? (
          <div className="auth-loading" role="status">Checking your session…</div>
        ) : auth?.authenticated ? (
          <>
            <div className="auth-eyebrow"><span /> ACCOUNT READY</div>
            <h1 id="auth-title">Welcome to your workspace.</h1>
            <p className="auth-description">You are signed in as <strong>{auth.user?.email}</strong>.</p>
            <div className="workspace-summary">
              <span className="workspace-icon"><GridIcon /></span>
              <span><b>{workspace?.name || "Your workspace"}</b><small>{workspace?.role || "member"} · Personal workspace</small></span>
              <span className="workspace-status"><CheckIcon /> Ready</span>
            </div>
            <div className="connection-placeholder">
              <div className="connection-heading"><span className="google-mark">G</span><span><b>Google Search Console</b><small>Connect your verified search property</small></span></div>
              <span className="connection-state">NOT CONNECTED</span>
              <p>Search Console connection is the next setup step. No search data has been imported yet.</p>
            </div>
            <a className="auth-primary" href="/app">Open workspace <ArrowIcon /></a>
            <button className="auth-secondary" type="button" onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
          </>
        ) : (
          <>
            <div className="auth-eyebrow"><span /> YOUR SEARCH WORKSPACE</div>
            <h1 id="auth-title">A clearer view of organic search starts here.</h1>
            <p className="auth-description">Sign in with Google. Your first sign-in creates a private workspace for your account.</p>
            {error && <div className="auth-message" role="alert">{errorMessages[error] || "Sign-in could not be completed."}</div>}
            {auth?.setupRequired ? (
              <div className="auth-message auth-message-muted">Account setup is not active yet. The database and Google OAuth configuration must be connected before sign-in can begin.</div>
            ) : (
              <a className="auth-primary" href="/api/auth/google/start"><span className="google-mark">G</span> Continue with Google <ArrowIcon /></a>
            )}
            <p className="auth-legal">By continuing, you agree to use OrgaRank in accordance with its terms and privacy policy.</p>
          </>
        )}
      </section>
      <footer className="auth-footer">ORGANIC SEARCH INTELLIGENCE <span>·</span> ORGARANK</footer>
    </main>
  );
}
