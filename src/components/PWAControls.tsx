import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import { CloseIcon, DownloadIcon, RefreshIcon } from "./Brand";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()));

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  }

  if (deferredPrompt) {
    return (
      <button
        type="button"
        className={`pwa-install-btn ${compact ? "is-compact" : ""}`}
        onClick={handleInstall}
        title="Install OrgaRank app"
      >
        <DownloadIcon />
        {!compact && <span>Install app</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          className={`pwa-install-btn ${compact ? "is-compact" : ""}`}
          onClick={() => setShowIOSGuide(true)}
          title="Install on iPhone or iPad"
        >
          <DownloadIcon />
          {!compact && <span>Install iOS</span>}
        </button>
        {showIOSGuide && (
          <div className="cmd-backdrop" role="presentation" onClick={() => setShowIOSGuide(false)}>
            <div className="cmd-dialog ios-install-modal" role="dialog" aria-modal="true" aria-label="Install OrgaRank on iOS" onClick={(e) => e.stopPropagation()}>
              <div className="slide-drawer-head">
                <div>
                  <span className="plan-eyebrow">Add to home screen</span>
                  <h3>Install OrgaRank</h3>
                </div>
                <button type="button" className="drawer-close-btn" onClick={() => setShowIOSGuide(false)} aria-label="Close">
                  <CloseIcon />
                </button>
              </div>
              <p className="drawer-copy">1. Tap the <strong>Share</strong> icon in Safari.<br />2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  if (online) return null;

  return (
    <div className="offline-pill no-print" role="status">
      <span className="offline-dot" aria-hidden="true" />
      <span>Offline mode — showing cached shell</span>
    </div>
  );
}

type ErrorBoundaryState = { hasError: boolean; message: string };

export class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || "Unexpected rendering error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("OrgaRank ErrorBoundary:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary-screen" role="alert">
          <div className="error-boundary-card">
            <img src="/logo.png" alt="OrgaRank" width={42} height={42} />
            <h1>Something interrupted this view.</h1>
            <p>{this.state.message}</p>
            <button
              type="button"
              className="button button-dark"
              onClick={() => window.location.reload()}
            >
              <RefreshIcon />
              <span>Reload workspace</span>
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
