import { assert, describe, it } from "@effect/vitest";

import {
  composeBody,
  noteSegments,
  type Segment,
  type SegmentEdit,
  startEdit,
  withOwnTail,
} from "./noteEdit.ts";

const MIXED = [
  "My own opening.",
  "",
  "> [!ai] A title the AI gave",
  "> The AI's first.",
  ">",
  "> The AI's second.",
  "",
  "## How it connects",
  "",
  "> [!ai-part]",
  "> The AI wrote this Part.",
  "",
  "Related: [[Deep work]]",
].join("\n");

const segmentSummary = (segment: Segment) =>
  segment.kind === "own"
    ? { own: segment.markdown }
    : { ai: segment.scope, text: segment.text, heading: segment.heading?.text ?? null };

describe("noteSegments and composeBody", () => {
  it("splits a Note into the user's runs and each AI run, and saves it unchanged as written", () => {
    const segments = noteSegments(MIXED, false);

    assert.deepStrictEqual(segments.map(segmentSummary), [
      { own: "My own opening." },
      {
        ai: "paragraphs",
        text: "A title the AI gave\n\nThe AI's first.\n\nThe AI's second.",
        heading: null,
      },
      { ai: "part", text: "The AI wrote this Part.", heading: "How it connects" },
      { own: "Related: [[Deep work]]" },
    ]);
    assert.deepStrictEqual(composeBody(segments, segments.map(startEdit)), {
      body: MIXED,
      aiNote: false,
    });
  });

  it("puts the user's words in place of the AI text they rewrote, and keeps corrected AI text marked", () => {
    const segments = noteSegments(MIXED, false);
    const edits: ReadonlyArray<SegmentEdit> = [
      { yours: "My own opening, sharper.", yourHeading: "", corrected: null },
      { yours: "", yourHeading: "", corrected: "The AI's first, with a typo fixed." },
      { yours: "In my words.", yourHeading: "Where it leads", corrected: null },
      { yours: "Related: [[Deep work]]", yourHeading: "", corrected: null },
    ];

    assert.deepStrictEqual(composeBody(segments, edits), {
      body: [
        "My own opening, sharper.",
        "",
        "> [!ai]",
        "> The AI's first, with a typo fixed.",
        "",
        "## Where it leads",
        "",
        "In my words.",
        "",
        "Related: [[Deep work]]",
      ].join("\n"),
      aiNote: false,
    });
  });

  it("keeps AI code as written when its correction is saved untouched", () => {
    const body = [
      "> [!ai]",
      "> Cache it:",
      ">",
      "> ```python",
      "> def fib(n):",
      ">",
      ">",
      ">     return n",
      "> ```",
    ].join("\n");
    const [segment] = noteSegments(body, false);
    assert(segment?.kind === "ai", "expected an AI segment");
    const edit = { ...startEdit(segment), corrected: segment.text };

    assert.strictEqual(composeBody([segment], [edit]).body, body);
  });

  it("keeps the indent of the user's first line, which makes it a code block", () => {
    const body = "    const kept = true;\n\nThen text.\n\n> [!ai]\n> The AI's line.";
    const segments = noteSegments(body, false);

    assert.deepStrictEqual(composeBody(segments, segments.map(startEdit)), {
      body,
      aiNote: false,
    });
  });

  it("keeps a Note marked as a whole marked until the user rewrites it", () => {
    const body = "The AI wrote all of this.\n\n- and this list";
    const segments = noteSegments(body, true);

    assert.deepStrictEqual(composeBody(segments, segments.map(startEdit)), { body, aiNote: true });
    assert.deepStrictEqual(
      composeBody(segments, [{ yours: "Mine now.", yourHeading: "", corrected: null }]),
      { body: "Mine now.", aiNote: false },
    );
  });

  it("keeps the AI's words marked, and the user's added words unmarked, on a Note the AI wrote whole", () => {
    const body = "The AI wrote all of this.";
    const segments = withOwnTail(noteSegments(body, true), body.length);
    const edits = segments.map(startEdit);
    edits[1] = { yours: "My own addition.", yourHeading: "", corrected: null };

    assert.deepStrictEqual(composeBody(segments, segments.map(startEdit)), { body, aiNote: true });
    assert.deepStrictEqual(composeBody(segments, edits), {
      body: "> [!ai]\n> The AI wrote all of this.\n\nMy own addition.",
      aiNote: false,
    });
  });

  it("gives an empty Note one field, so its first words can be written", () => {
    const segments = noteSegments("", false);

    assert.deepStrictEqual(
      composeBody(segments, [{ yours: "Who they are to me.", yourHeading: "", corrected: null }]),
      { body: "Who they are to me.", aiNote: false },
    );
  });
});
