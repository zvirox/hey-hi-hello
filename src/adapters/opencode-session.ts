export interface Continuation {
  ids: string[];
  workspace: string;
  fingerprint: string;
}
export class SessionLedger {
  private sessions = new Map<
    string,
    { spent: number; seen: Set<string>; pending?: Continuation | undefined; suspended: boolean }
  >();
  known(session: string) {
    return this.sessions.has(session);
  }
  private state(session: string) {
    let state = this.sessions.get(session);
    if (!state && session && this.sessions.size < 128) {
      state = { spent: 0, seen: new Set(), suspended: false };
      this.sessions.set(session, state);
    }
    return state;
  }
  reserve(session: string, message: string, identity: string, tokens: number) {
    const state = this.state(session);
    if (
      !state ||
      state.suspended ||
      !message ||
      !identity ||
      !Number.isSafeInteger(tokens) ||
      tokens < 0
    )
      return "unknown";
    const key = JSON.stringify([message, identity]);
    if (state.seen.has(key)) return "duplicate";
    if (state.seen.size >= 512) return "unknown";
    if (state.spent + tokens > 12000) return "over_budget";
    state.seen.add(key);
    state.spent += tokens;
    return "reserved";
  }
  remaining(session: string) {
    const state = this.state(session);
    return !state || state.suspended ? 0 : 12000 - state.spent;
  }
  suspend(session: string) {
    const state = this.state(session);
    if (state) {
      state.suspended = true;
      state.pending = undefined;
    }
  }
  continuation(session: string) {
    return this.sessions.get(session)?.pending;
  }
  defer(session: string, next?: Continuation) {
    const state = this.state(session);
    if (!state || state.suspended) return;
    if (next && next.ids.length <= 32) state.pending = next;
    else state.pending = undefined;
  }
}
