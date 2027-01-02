// In English collation the slug alphabet sorts as "-" < digits < letters.
// Avoid initializing ICU for this common case. Choose once per collection:
// mixing comparators on individual pairs would break transitivity.
const locale = process.env.LC_ALL || process.env.LC_COLLATE || process.env.LANG || "";
const simple =
  (!locale && process.platform === "linux") || /^(?:en|C|POSIX)(?:[._-]|$)/i.test(locale);
const nativeOrder = (a: string, b: string) => a.localeCompare(b);
const asciiOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function idOrder(items: readonly { id: string }[]) {
  return simple && items.every(({ id }) => /^[a-z0-9-]+$/.test(id)) ? asciiOrder : nativeOrder;
}

// Compare full paths only for flat sibling folders. The slash after a
// shorter slug sorts after "-" and before digits in both orderings.
export function fileOrder(items: readonly { filePath: string }[]) {
  const first = items[0]?.filePath;
  if (!simple || !first) return nativeOrder;
  const prefix = first.slice(0, first.lastIndexOf("/", first.lastIndexOf("/") - 1) + 1);
  return items.every(
    ({ filePath }) =>
      filePath.startsWith(prefix) && /^[a-z0-9-]+\/SKILL\.md$/.test(filePath.slice(prefix.length)),
  )
    ? asciiOrder
    : nativeOrder;
}
