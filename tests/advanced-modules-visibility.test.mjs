import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("unpriced Agency Hub is absent from customer workspace navigation", () => {
  const authPage = read("../src/components/AuthPage.tsx");
  assert.doesNotMatch(authPage, /\{ id: "agency", label: "Agency hub"/);
  assert.match(authPage, /\{ id: "account", label: "Plan & account"/);
});

test("unpriced MCP and API hubs are not rendered as Strategy Lab tabs", () => {
  const strategyLab = read("../src/components/StrategyLabPanel.tsx");
  assert.doesNotMatch(strategyLab, /label: "MCP \/ AI Control"/);
  assert.doesNotMatch(strategyLab, /label: "API & MCP Hub"/);
  assert.doesNotMatch(strategyLab, /McpConnectPanel|DeveloperHubPanel/);
  assert.match(strategyLab, /label: "SEO strategy tools"/);
});

test("unpriced client portal navigation is hidden while the module source remains", () => {
  const enterpriseStudio = read("../src/components/EnterpriseStudioPanel.tsx");
  assert.doesNotMatch(enterpriseStudio, /label: "Portals & Sheets"/);
  assert.match(enterpriseStudio, /subTab === "agency"/);
});

test("onboarding no longer sends customers into hidden MCP tools", () => {
  const onboarding = read("../src/components/OnboardingWizard.tsx");
  assert.match(onboarding, /title: "Set up scheduled reports"/);
  assert.match(onboarding, /onNavigateTab\?\.\("ops"\)/);
  assert.doesNotMatch(onboarding, /onNavigateTab\?\.\("mcp"\)/);
});

test("underlying Agency Hub and developer modules remain in the repository", () => {
  assert.match(read("../src/components/AgencyHubPanel.tsx"), /White-label branding/);
  assert.match(read("../src/components/McpConnectPanel.tsx"), /AI Agent Control/);
  assert.match(read("../src/components/DeveloperHubPanel.tsx"), /REST &amp; MCP API Reference/);
});
