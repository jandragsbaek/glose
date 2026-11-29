import { assert, describe, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { parseReadingListFile, renderReadingListFile } from "./readingListFile.ts";

describe("Reading list file", () => {
  it("keeps the Note a list started from as a wikilink, and reads a list without one", () => {
    const markdown = renderReadingListFile(
      {
        question: "What does TLS hide?",
        known: "TLS hides what you send",
        readings: [],
        from: "TLS hides what you send, not who you talk to",
      },
      "\n# What does TLS hide?\n",
    );

    assert.include(markdown, 'from: "[[TLS hides what you send, not who you talk to]]"');
    assert.strictEqual(
      Option.getOrThrow(parseReadingListFile(markdown)).from,
      "TLS hides what you send, not who you talk to",
    );
    assert.strictEqual(
      Option.getOrThrow(parseReadingListFile("---\nglose: reading-list\nquestion: Why?\n---\n"))
        .from,
      null,
    );
  });
});
