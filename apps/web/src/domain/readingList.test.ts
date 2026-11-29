import { assert, describe, it } from "@effect/vitest";
import { BOOK_TEXT_DETAILS, type GraphNode, type Source } from "@glose/contracts";

import { minutesOf, routeOf } from "./readingList.ts";

const article = (id: string, change: Partial<Source>): Source => ({
  id,
  familyName: "Site",
  givenName: null,
  title: id,
  firstPublished: 2024,
  edition: null,
  editionYear: null,
  publisher: null,
  translator: null,
  ...BOOK_TEXT_DETAILS,
  kind: "article",
  hasText: true,
  videoLink: null,
  videoFile: null,
  readingPlace: null,
  readingStep: "read",
  readingStart: null,
  freeText: "",
  modified: 0,
  added: 0,
  ...change,
});

const note = (id: string, sourceId: string): GraphNode => ({
  id,
  kind: "note",
  title: id,
  sourceId,
  body: "",
  aiText: false,
  aiTitle: false,
  page: null,
  growth: null,
  created: null,
  updated: null,
  tended: null,
  properties: [],
});

describe("routeOf", () => {
  it("sets the stops in route order and marks the one being read as here", () => {
    const stops = routeOf(
      {
        readings: [
          { source: "Deep", place: "deeper", minutes: 15 },
          { source: "Intro", place: "start", minutes: 8 },
          { source: "Walk", place: "core", minutes: 25 },
          { source: "Spec", place: "core", minutes: 12 },
        ],
      },
      [
        article("Intro", { readingStep: "extraction" }),
        article("Walk", { readingPlace: 12 }),
        article("Spec", {}),
      ],
      [note("TLS hides what I read", "Intro"), note("Elsewhere", "Other")],
    );
    assert.deepStrictEqual(
      stops.map((stop) => [stop.reading.source, stop.state, stop.notes.length]),
      [
        ["Intro", "done", 1],
        ["Walk", "here", 0],
        ["Spec", "new", 0],
        ["Deep", "new", 0],
      ],
    );
    assert.deepStrictEqual(minutesOf(stops), { total: 60, read: 8 });
  });

  it("marks the first page not started as here when none is being read", () => {
    const stops = routeOf(
      {
        readings: [
          { source: "Intro", place: "start", minutes: 8 },
          { source: "Walk", place: "core", minutes: 25 },
        ],
      },
      [article("Intro", { readingStep: "done" })],
      [],
    );
    assert.deepStrictEqual(
      stops.map((stop) => stop.state),
      ["done", "here"],
    );
  });
});
