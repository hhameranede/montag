import { useEffect, useState } from "react";
import { CheckCircleIcon, CloseIcon } from "./Brand";

type OnboardingState = {
  brandTermsDone: boolean;
  alertRuleDone: boolean;
  googleConnectedDone: boolean;
  dismissed: boolean;
};

export function OnboardingWizard({
  isSandbox = false,
  onNavigateTab,
}: {
  isSandbox?: boolean;
  onNavigateTab?: (tab: "csv" | "enterprise" | "mcp") => void;
}) {
  const [state, setState] = useState<OnboardingState>({
    brandTermsDone: isSandbox,
    alertRuleDone: false,
    googleConnectedDone: isSandbox,
    dismissed: false,
  });

  useEffect(() => {
    if (isSandbox) return;
    fetch("/api/workspace/onboarding")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { onboarding?: OnboardingState } | null) => {
        if (d?.onboarding) setState(d.onboarding);
      })
      .catch(() => {});
  }, [isSandbox]);

  async function save(next: OnboardingState) {
    setState(next);
    if (isSandbox) return;
    await fetch("/api/workspace/onboarding", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => {});
  }

  if (state.dismissed) return null;

  const doneCount = [state.googleConnectedDone, state.brandTermsDone, state.alertRuleDone].filter(Boolean).length;
  const steps = [
    {
      key: "googleConnectedDone" as const,
      title: "Connect Google or import GSC CSV",
      hint: "Feed real queries into matrices & clustering",
      done: state.googleConnectedDone,
      action: () => onNavigateTab?.("csv"),
    },
    {
      key: "brandTermsDone" as const,
      title: "Set brand terms & OKR targets",
      hint: "Separate branded demand & track quarterly growth",
      done: state.brandTermsDone,
      action: () => onNavigateTab?.("enterprise"),
    },
    {
      key: "alertRuleDone" as const,
      title: "Configure MCP / AI or Slack alerts",
      hint: "Automate digests, watchdogs & AI agent control",
      done: state.alertRuleDone,
      action: () => onNavigateTab?.("mcp"),
    },
  ];

  return (
    <section className="onboarding-card" aria-label="Workspace onboarding checklist">
      <div className="onboarding-head">
        <div>
          <span className="plan-eyebrow">Quick start · {doneCount}/3 complete</span>
          <h4>Launch your workspace in 3 steps</h4>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void save({ ...state, dismissed: true })}
          aria-label="Dismiss onboarding"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="onboarding-steps">
        {steps.map((step) => (
          <div key={step.key} className={`onboarding-step ${step.done ? "is-done" : ""}`}>
            <button
              type="button"
              className="onboarding-check"
              onClick={() => void save({ ...state, [step.key]: !step.done })}
              aria-label={`Mark "${step.title}" ${step.done ? "incomplete" : "complete"}`}
            >
              <CheckCircleIcon />
            </button>
            <div onClick={step.action} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && step.action()}>
              <strong>{step.title}</strong>
              <small>{step.hint}</small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
