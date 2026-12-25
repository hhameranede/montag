export type GoogleSetupState =
  | "disconnected"
  | "missing_both"
  | "missing_search_console"
  | "missing_analytics"
  | "ready";

export type GoogleSetupStatus = {
  connected?: boolean;
  searchConsoleProperties?: unknown[] | null;
  analyticsProperties?: unknown[] | null;
} | null | undefined;

export function getGoogleSetupState(status: GoogleSetupStatus): GoogleSetupState;
