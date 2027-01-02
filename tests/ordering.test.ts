import { expect, it } from "vitest";
import { fileOrder, idOrder } from "../src/ordering.js";

it("preserves native ordering for prefixes, punctuation, mixed case and nested paths", () => {
  const ids = [
    "foo",
    "foo-1",
    "foo-10",
    "foo0",
    "foo0-2",
    "1-foo",
    "12",
    "foo-2",
    "fooz",
    "fooa",
    "foo-bar",
  ];
  for (const names of [ids, [...ids, "Foo", "über", "a-b/c", "éclair", "str_1"]]) {
    const files = names.map((name) => `/shared dir/skills/${name}/SKILL.md`);
    expect([...files].sort(fileOrder(files.map((filePath) => ({ filePath }))))).toEqual(
      [...files].sort((a, b) => a.localeCompare(b)),
    );
    expect([...names].sort(idOrder(names.map((id) => ({ id }))))).toEqual(
      [...names].sort((a, b) => a.localeCompare(b)),
    );
  }
});
