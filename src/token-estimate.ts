const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/gu;

/** Rough token estimate: CJK characters count as one token, other text as four bytes per token. */
export function estimateTokens(content: string): number {
  const cjk = (content.match(CJK_PATTERN) ?? []).length;
  return Math.ceil(cjk + (content.length - cjk) / 4);
}
