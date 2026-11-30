import { assert, describe, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { NoteProperty } from "@glose/contracts";

import { buildGraphView, type GraphFile } from "./graphView.ts";

const ARENDT = [
  "---",
  "glose: source",
  "author-family: Arendt",
  "title: The Human Condition",
  "first-published: 1958",
  "---",
  "",
  "Start at [[Natality]].",
].join("\n");

const noDates = { created: null, updated: null, tended: null } as const;

const noteFields = (source: string): ReadonlyArray<NoteProperty> => [
  { key: "glose", kind: "text", value: "note", locked: true },
  { key: "source", kind: "text", value: source, locked: true },
];

const note = (source: string, body: string) =>
  ["---", "glose: note", `source: "${source}"`, "---", "", body].join("\n");

describe("buildGraphView", () => {
  it("reads Sources, Notes and plain Markdown, and gives each Note its Source", () => {
    const view = buildGraphView([
      { name: "Arendt 1958 The Human Condition", markdown: ARENDT },
      { name: "Natality", markdown: note("[[Arendt 1958 The Human Condition]]", "Beginnings.") },
      { name: "Plurality", markdown: note("[[arendt 1958 the human condition]]", "Many.") },
      { name: "Inbox", markdown: "Written in another editor." },
    ]);

    assert.deepStrictEqual(view.nodes, [
      {
        id: "Arendt 1958 The Human Condition",
        kind: "source",
        title: "The Human Condition",
        sourceId: null,
        body: "Start at [[Natality]].",
        aiText: false,
        aiTitle: false,
        page: null,
        growth: null,
        ...noDates,
        properties: [
          { key: "glose", kind: "text", value: "source", locked: true },
          { key: "author-family", kind: "text", value: "Arendt", locked: true },
          { key: "title", kind: "text", value: "The Human Condition", locked: true },
          { key: "first-published", kind: "number", value: 1958, locked: true },
        ],
      },
      {
        id: "Inbox",
        kind: "note",
        title: "Inbox",
        sourceId: null,
        body: "Written in another editor.",
        aiText: false,
        aiTitle: false,
        page: null,
        growth: "seed",
        ...noDates,
        properties: [],
      },
      {
        id: "Natality",
        kind: "note",
        title: "Natality",
        sourceId: "Arendt 1958 The Human Condition",
        body: "Beginnings.",
        aiText: false,
        aiTitle: false,
        page: null,
        growth: "seed",
        ...noDates,
        properties: noteFields("[[Arendt 1958 The Human Condition]]"),
      },
      {
        id: "Plurality",
        kind: "note",
        title: "Plurality",
        sourceId: "Arendt 1958 The Human Condition",
        body: "Many.",
        aiText: false,
        aiTitle: false,
        page: null,
        growth: "seed",
        ...noDates,
        properties: noteFields("[[arendt 1958 the human condition]]"),
      },
    ]);
  });

  it("links the way Obsidian does: any case, aliases, headings, embeds and the source field", () => {
    const files: ReadonlyArray<GraphFile> = [
      { name: "Arendt 1958 The Human Condition", markdown: ARENDT },
      {
        name: "Natality",
        markdown: note(
          "[[Arendt 1958 The Human Condition]]",
          "See [[plurality|many people]], [[Plurality#Speech]] and ![[Speech]].",
        ),
      },
      { name: "Plurality", markdown: "Back to [[Natality]] and to [[Natality.md]]." },
      { name: "Speech", markdown: "No links." },
    ];

    assert.deepStrictEqual(buildGraphView(files).links, [
      { from: "Arendt 1958 The Human Condition", to: "Natality" },
      { from: "Natality", to: "Arendt 1958 The Human Condition" },
      { from: "Natality", to: "Plurality" },
      { from: "Natality", to: "Speech" },
      { from: "Plurality", to: "Natality" },
    ]);
  });

  it("makes no Link to a missing file, to itself, or from inside code", () => {
    const view = buildGraphView([
      {
        name: "Natality",
        markdown: [
          "[[Natality]] and [[Not written yet]].",
          "`[[Plurality]]`",
          "```",
          "[[Plurality]]",
          "```",
        ].join("\n"),
      },
      { name: "Plurality", markdown: "" },
    ]);

    assert.deepStrictEqual(view.links, []);
  });

  it("finds AI text by either AI mark, but not a callout inside code", () => {
    const aiText = (markdown: string) => buildGraphView([{ name: "N", markdown }]).nodes[0]?.aiText;

    assert.isTrue(aiText(["---", "glose: note", "ai: true", "---", "", "All of it."].join("\n")));
    assert.isTrue(aiText(["Mine.", "", "> [!AI]- Folded", "> The AI's."].join("\n")));
    assert.isTrue(aiText(["## Early life", "> [!ai-part]", "> The AI's."].join("\n")));
    assert.isFalse(aiText(["---", "ai: false", "---", "", "> [!note]", "> Mine."].join("\n")));
    assert.isFalse(aiText(["```", "> [!ai]", "```", "Write `> [!ai]` to mark it."].join("\n")));
  });

  it("reads a Person, with the name it is matched by, and no Source or Growth", () => {
    const [person, named] = buildGraphView([
      {
        name: "Cal Newport",
        markdown: [
          "---",
          "glose: person",
          "family: Newport",
          "given: Cal",
          "born: 1982",
          "---",
          "",
          "His deep work leans on [[Flow]].",
        ].join("\n"),
      },
      { name: "Sophie Leroy", markdown: ["---", "glose: person", "---", ""].join("\n") },
    ]).nodes;

    assert.deepStrictEqual(person, {
      id: "Cal Newport",
      kind: "person",
      title: "Cal Newport",
      sourceId: null,
      body: "His deep work leans on [[Flow]].",
      aiText: false,
      aiTitle: false,
      page: null,
      growth: null,
      ...noDates,
      properties: [
        { key: "glose", kind: "text", value: "person", locked: true },
        { key: "family", kind: "text", value: "Newport", locked: false },
        { key: "given", kind: "text", value: "Cal", locked: false },
        { key: "born", kind: "number", value: 1982, locked: false },
      ],
      person: { family: "Newport", given: "Cal" },
    });
    assert.deepStrictEqual(named?.person, { family: "Leroy", given: "Sophie" });
  });

  it("finds a file for every wikilink in the demo Vault", () => {
    const folder = NodePath.join(import.meta.dirname, "../../../../demo/Vault");
    const files = NodeFS.readdirSync(folder)
      .filter((entry) => entry.endsWith(".md"))
      .map((entry) => ({
        name: entry.slice(0, -".md".length),
        markdown: NodeFS.readFileSync(NodePath.join(folder, entry), "utf8"),
      }));
    const written = files.reduce(
      (count, file) => count + new Set(file.markdown.match(/\[\[[^\]|#]+/gu)).size,
      0,
    );
    const view = buildGraphView(files);

    assert.strictEqual(view.nodes.filter((node) => node.kind === "source").length, 13);
    assert.strictEqual(view.nodes.filter((node) => node.kind === "person").length, 2);
    const notes = view.nodes.filter((node) => node.kind === "note");
    assert.notInclude(
      notes.map((note) => note.sourceId),
      null,
    );
    assert.strictEqual(view.links.length, written);
  });
});
