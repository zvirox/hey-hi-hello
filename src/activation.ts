import type { ActivationEvent } from "./types.js";

// Prompt delivery is a request to read, never a host tool invocation.
export function routingEvents(
  outcome:
    | "selected"
    | "injected"
    | "skipped"
    | "no_match"
    | "token_budget"
    | "selection_limits"
    | "duplicate"
    | "capped"
    | "state_unavailable"
    | "error",
): ActivationEvent[] {
  const timestamp = new Date().toISOString();
  if (outcome === "error" || outcome === "state_unavailable")
    return [{ state: "failed", evidence: outcome, timestamp }];
  if (outcome !== "selected" && outcome !== "injected")
    return [{ state: "skipped", evidence: outcome, timestamp }];
  return [
    { state: "discovered", evidence: "inventory", timestamp },
    { state: "selected", evidence: "ranking", timestamp },
    {
      state: "not_verifiable",
      evidence: outcome === "injected" ? "prompt_hint" : "rank_only",
      timestamp,
    },
  ];
}
