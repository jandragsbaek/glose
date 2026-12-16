import { assert, describe, it } from "@effect/vitest";

import { toFileName } from "./fileName.ts";

describe("toFileName", () => {
  it("drops the dots and spaces Windows refuses at the end of a name", () => {
    assert.strictEqual(toFileName("Notes. . ."), "Notes");
    assert.strictEqual(toFileName("a.b"), "a.b");
  });

  it("drops a trailing dot left when a long name is cut", () => {
    assert.strictEqual(toFileName(`${"a".repeat(119)}.b`), "a".repeat(119));
  });
});
