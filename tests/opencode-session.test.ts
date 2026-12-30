import { expect, it } from "vitest";
import { SessionLedger } from "../src/adapters/opencode-session.js";

it("reserves concurrent additions once and keeps sessions independent", () => {
  const ledger = new SessionLedger();
  expect(ledger.reserve("s", "m", "a", 8000)).toBe("reserved");
  expect(ledger.reserve("s", "m", "a", 8000)).toBe("duplicate");
  expect(ledger.reserve("s", "m2", "b", 4001)).toBe("over_budget");
  expect(ledger.reserve("s", "m2", "b", 4000)).toBe("reserved");
  expect(ledger.reserve("other", "m", "a", 8000)).toBe("reserved");
  ledger.suspend("s");
  expect(ledger.reserve("s", "m3", "a", 1)).toBe("unknown");
});
