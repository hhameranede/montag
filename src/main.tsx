import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ClientPortalPage } from "./components/ClientPortalPage";
import { AppErrorBoundary, OfflineIndicator } from "./components/PWAControls";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found.");
}

const portalMatch = window.location.pathname.match(/^\/portal\/([a-z0-9-]{6,48})\/?$/i);

createRoot(rootElement).render(
  <StrictMode>
    <AppErrorBoundary>
      <OfflineIndicator />
      {portalMatch ? <ClientPortalPage slug={portalMatch[1]} /> : <App />}
    </AppErrorBoundary>
  </StrictMode>,
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Ignore SW registration failures in restricted preview frames.
    });
  });
}
