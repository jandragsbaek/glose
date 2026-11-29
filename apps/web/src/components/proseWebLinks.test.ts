import { assert, describe, it } from "@effect/vitest";
import { EditorSelection, EditorState } from "@codemirror/state";

import { linkedText, webLinkTarget } from "./proseWebLinks.ts";

const at = (doc: string, from: number, to = from) =>
  webLinkTarget(EditorState.create({ doc, selection: EditorSelection.range(from, to) }));

const DOC = "Read [the post](https://x.com/a) and [[Busy]] today.";

describe("webLinkTarget", () => {
  it("finds the link the caret or selection is in", () => {
    const target = at(DOC, DOC.indexOf("post"));
    assert.strictEqual(target?.words, "the post");
    assert.strictEqual(target?.link?.address, "https://x.com/a");
    assert.strictEqual(at(DOC, 0, DOC.indexOf("post"))?.from, DOC.indexOf("["));
  });

  it("takes chosen words without their spaces, or the caret for new words", () => {
    const from = DOC.indexOf(" today");
    assert.deepStrictEqual(at(DOC, from, DOC.length - 1), {
      from: from + 1,
      to: DOC.length - 1,
      link: null,
      words: "today",
    });
    assert.deepStrictEqual(at(DOC, 2), { from: 2, to: 2, link: null, words: "" });
  });

  it("refuses words over a Reference or across lines", () => {
    assert.isNull(at(DOC, DOC.indexOf("and"), DOC.indexOf("today")));
    assert.isNull(at("one\ntwo", 0, 7));
  });
});

describe("linkedText", () => {
  it("writes the words with the new address, and keeps an autolink's own form", () => {
    const link = at(DOC, DOC.indexOf("post"));
    if (link === null) throw new Error("no link");
    assert.strictEqual(linkedText(link, "https://y.dk", link.words), "[the post](https://y.dk)");
    const auto = at("<https://x.com>", 3);
    if (auto === null) throw new Error("no autolink");
    assert.strictEqual(linkedText(auto, "https://y.dk", auto.words), "<https://y.dk>");
  });
});
