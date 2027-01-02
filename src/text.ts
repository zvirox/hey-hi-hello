/**
 * Escape C0/C1 control characters (including ANSI escapes and OSC 52) before
 * text is shown to a terminal or injected into an agent's context.
 */
export function sanitizeDisplay(value: string): string {
  return value.replace(/\p{Cc}/gu, (character) => {
    const code = character.charCodeAt(0).toString(16).padStart(2, "0");
    return `\\x${code}`;
  });
}

/** Human-readable number with thousands separators, locale-independent. */
export function formatTokens(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
