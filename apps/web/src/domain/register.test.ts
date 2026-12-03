import { assert, describe, it } from "@effect/vitest";
import { BOOK_TEXT_DETAILS, type GraphNode, type GraphView, type Source } from "@glose/contracts";

import { filterRecords, groupRecords, sourceRecords } from "./register.ts";

interface Shelved {
  readonly familyName: string;
  readonly firstPublished: number | null;
  readonly added: Date;
}

const source = (
  id: string,
  { familyName, firstPublished, added }: Shelved,
  more: Partial<Source> = {},
): Source => ({
  id,
  familyName,
  givenName: null,
  title: id,
  firstPublished,
  edition: null,
  editionYear: null,
  publisher: "A publisher",
  translator: null,
  ...BOOK_TEXT_DETAILS,
  hasText: false,
  videoLink: null,
  videoFile: null,
  readingPlace: null,
  readingStep: "done",
  readingStart: null,
  freeText: "",
  modified: added.getTime(),
  added: added.getTime(),
  ...more,
});

const note = (id: string, sourceId: string | null, page: string | null = null): GraphNode => ({
  id,
  kind: "note",
  title: id,
  sourceId,
  body: "",
  aiText: false,
  aiTitle: false,
  page,
  growth: "seed",
  created: null,
  updated: null,
  tended: null,
  properties: [],
});

const sourceNode = (id: string): GraphNode => ({ ...note(id, null), kind: "source" });

const NEWPORT = source(
  "Deep Work",
  { familyName: "Newport", firstPublished: 2016, added: new Date(2026, 9, 15) },
  {
    givenName: "Cal",
  },
);
const FLOW = source("Flow", {
  familyName: "Csikszentmihalyi",
  firstPublished: 1990,
  added: new Date(2026, 8, 6),
});
const ZINSSER = source(
  "On Writing Well",
  { familyName: "Zinsser", firstPublished: 1976, added: new Date(2026, 10, 9) },
  {
    readingStep: "extraction",
    publisher: null,
  },
);
const ORSTED = source("Aanden i Naturen", {
  familyName: "Ørsted",
  firstPublished: 1850,
  added: new Date(2026, 10, 2),
});

const GRAPH: GraphView = {
  nodes: [
    sourceNode("Deep Work"),
    sourceNode("Flow"),
    sourceNode("On Writing Well"),
    note("Attention residue", "Deep Work", "42"),
    note("Shutdown ritual", "Deep Work"),
    note("Flow needs clear goals", "Flow", "54"),
    note("Clutter", "On Writing Well"),
    note("A thought of my own", null),
  ],
  links: [
    { from: "Attention residue", to: "Flow needs clear goals" },
    { from: "Flow needs clear goals", to: "Shutdown ritual" },
    { from: "Attention residue", to: "Shutdown ritual" },
    { from: "On Writing Well", to: "Attention residue" },
    { from: "Clutter", to: "A thought of my own" },
  ],
};

describe("sourceRecords", () => {
  it("counts each Source's Notes, their Locations, and the Links its Notes share with other Sources", () => {
    const records = sourceRecords([NEWPORT, FLOW, ZINSSER], GRAPH);

    assert.deepStrictEqual(
      records.map((record) => ({
        id: record.source.id,
        call: record.call,
        notes: record.notes,
        located: record.located,
        linked: Object.fromEntries(record.linked),
        missing: record.missing,
      })),
      [
        {
          id: "Deep Work",
          call: "NEW 2016",
          notes: 2,
          located: 1,
          linked: { Flow: 2, "On Writing Well": 1 },
          missing: [],
        },
        {
          id: "Flow",
          call: "CSI 1990",
          notes: 1,
          located: 1,
          linked: { "Deep Work": 2 },
          missing: [],
        },
        {
          id: "On Writing Well",
          call: "ZIN 1976",
          notes: 1,
          located: 0,
          linked: { "Deep Work": 1 },
          missing: ["publisher"],
        },
      ],
    );
  });
});

describe("filterRecords", () => {
  const records = sourceRecords([NEWPORT, FLOW, ZINSSER, ORSTED], GRAPH);
  const ids = (query: Parameters<typeof filterRecords>[1]) =>
    filterRecords(records, query, "da").map((record) => record.source.id);

  it("finds a Source by its title, its author or its call number", () => {
    assert.deepStrictEqual(
      [
        ids({ text: "deep", reading: "all", citation: "all", kind: "all" }),
        ids({ text: "ørsted", reading: "all", citation: "all", kind: "all" }),
        ids({ text: "csi 1990", reading: "all", citation: "all", kind: "all" }),
        ids({ text: "cal newport", reading: "all", citation: "all", kind: "all" }),
      ],
      [["Deep Work"], ["Aanden i Naturen"], ["Flow"], ["Deep Work"]],
    );
  });

  it("keeps the Sources in progress, or those missing data for a Citation", () => {
    assert.deepStrictEqual(
      [
        ids({ text: "", reading: "in-progress", citation: "all", kind: "all" }),
        ids({ text: "", reading: "all", citation: "missing", kind: "all" }),
      ],
      [["On Writing Well"], ["On Writing Well"]],
    );
  });

  it("keeps the Sources of one kind", () => {
    const article = source(
      "Attention Restoration",
      { familyName: "Kaplan", firstPublished: 1995, added: new Date(2026, 10, 20) },
      { kind: "article" },
    );
    const byKind = sourceRecords([NEWPORT, article], GRAPH);
    const kinds = (kind: Parameters<typeof filterRecords>[1]["kind"]) =>
      filterRecords(byKind, { text: "", reading: "all", citation: "all", kind }, "da").map(
        (record) => record.source.id,
      );

    assert.deepStrictEqual(
      [kinds("article"), kinds("book"), kinds("video")],
      [["Attention Restoration"], ["Deep Work"], []],
    );
  });
});

describe("groupRecords", () => {
  const records = sourceRecords([NEWPORT, FLOW, ZINSSER, ORSTED], GRAPH);
  const groups = (order: Parameters<typeof groupRecords>[1]) =>
    groupRecords(records, order, "da").map((group) => [
      group.key.kind === "month" ? `${group.key.year}-${group.key.month + 1}` : group.key.letter,
      group.records.map((record) => record.call),
    ]);

  it("groups by the month each Source was added, newest first", () => {
    assert.deepStrictEqual(groups("added"), [
      ["2026-11", ["ZIN 1976", "ØRS 1850"]],
      ["2026-10", ["NEW 2016"]],
      ["2026-9", ["CSI 1990"]],
    ]);
  });

  it("groups by the first letter in the interface language's alphabet", () => {
    assert.deepStrictEqual(groups("call"), [
      ["C", ["CSI 1990"]],
      ["N", ["NEW 2016"]],
      ["Z", ["ZIN 1976"]],
      ["Ø", ["ØRS 1850"]],
    ]);
  });
});
