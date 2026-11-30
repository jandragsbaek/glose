import { linkKey, type Point, PointNotFound, type PointState } from "@glose/contracts";
import * as Effect from "effect/Effect";
import type * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as Notes from "../vault/Notes.ts";
import * as Passages from "../vault/Passages.ts";
import { passageCite } from "../vault/passageFile.ts";
import * as Settings from "../settings/Settings.ts";
import { addPoints, type Live, type Load, patch } from "./liveSession.ts";
import { mapPoint, pointName, pointsOf } from "./sessionEntries.ts";
import type { SessionStore } from "./sessionStore.ts";

export interface PointInput {
  readonly id: string;
  readonly point: string;
}

type WritePointInput = PointInput & {
  readonly title: string;
  readonly text: string;
  readonly aiText: boolean;
  readonly page: string | null;
  readonly links: ReadonlyArray<string>;
};

interface PointDecision {
  readonly point: string;
  readonly change: (point: Point) => Point;
  readonly decision: string;
}

interface Written {
  readonly point: Point;
  readonly note: string;
  readonly page: string | null;
  readonly draft: string | null;
  readonly own: string;
  readonly related: ReadonlyArray<string>;
}

interface PointDeciding {
  readonly load: Load;
  readonly save: SessionStore["save"];
  readonly deciding: Semaphore.Semaphore;
}

interface WritePointDeps extends PointDeciding {
  readonly settings: Settings.Settings["Service"];
  readonly notes: Notes.Notes["Service"];
  readonly passages: Passages.Passages["Service"];
}

const findPoint = Effect.fn("Sessions.findPoint")(function* (
  session: Live,
  pointId: string,
  states: ReadonlyArray<PointState>,
) {
  const view = yield* SubscriptionRef.get(session.view);
  const point = pointsOf(view.entries).find((other) => other.id === pointId);
  if (point === undefined || !states.includes(point.state)) {
    return yield* new PointNotFound({ id: view.id, point: pointId });
  }
  return { point, view };
});

const decidePoint = Effect.fn("Sessions.decidePoint")(function* (
  session: Live,
  save: SessionStore["save"],
  { point: pointId, change, decision }: PointDecision,
) {
  session.decisions.push(decision);
  yield* patch(session, (view) => ({
    ...view,
    entries: mapPoint(view.entries, pointId, change),
  }));
  yield* save(session);
});

const currentCites = (passages: Passages.Passages["Service"], point: Point) =>
  Effect.forEach(point.passages ?? [], (cited) =>
    passages.get(cited.id).pipe(
      Effect.map((now) => ({ id: now.id, page: now.page, words: now.words })),
      Effect.orElseSucceed(() => cited),
    ),
  );

const textLine = ({ point, draft, own }: Written) => {
  if (draft === null) return own === "" ? "It has no text." : `In their own words: """${own}"""`;
  return draft === point.draft
    ? "It keeps your draft unchanged, marked as AI text."
    : `It keeps your draft, edited by them and marked as AI text: """${draft}"""`;
};

const writtenDecision = (written: Written) => {
  const { point, note, page, related } = written;
  return [
    `Wrote ${pointName(point)} as the Note [[${note}]]${page === null ? "" : `, page ${page}`}.`,
    textLine(written),
    related.length === 0 ? "" : `It links to ${related.map((name) => `[[${name}]]`).join(", ")}.`,
  ]
    .filter((line) => line !== "")
    .join(" ");
};

const makeAddPoint = ({ load, save, deciding }: PointDeciding) =>
  Effect.fn("Sessions.addPoint")(
    function* ({ id, title }: { readonly id: string; readonly title: string }) {
      const session = yield* load(id);
      const [point] = yield* addPoints(session, [
        {
          title,
          origin: "user",
          quote: null,
          repeats: null,
          pullsAgainst: null,
          links: [],
          draft: null,
          state: "kept",
          note: null,
          page: null,
        },
      ]);
      if (point !== undefined) {
        session.decisions.push(`Added ${pointName(point)} in their own words, to write.`);
      }
      yield* save(session);
    },
    (effect) => deciding.withPermit(effect),
  );

const makeWritePoint = ({ load, save, deciding, settings, notes, passages }: WritePointDeps) =>
  Effect.fn("Sessions.writePoint")(
    function* ({ id, point: pointId, title, text, aiText, page, links }: WritePointInput) {
      const session = yield* load(id);
      const { point, view } = yield* findPoint(session, pointId, ["kept"]);
      const { language } = (yield* settings.get).settings;
      const asked = new Set(links.map(linkKey));
      const related = point.links
        .filter((link) => asked.has(linkKey(link.note)))
        .map((link) => link.note);
      const draft = aiText && text !== "" ? text : null;
      const own = draft === null ? text : "";
      const cites = yield* currentCites(passages, point);
      const note = yield* notes.create({
        title,
        source: view.subject,
        page,
        text: own,
        draft,
        aiTitle: (point.origin !== "user" && point.origin !== "passage") || point.aiTitle === true,
        related,
        language: language ?? "en",
        footnotes: cites.map((cited, index) => ({
          label: `q${index + 1}`,
          text: passageCite(cited.id, cited.page, cited.words, language ?? "en"),
        })),
      });
      const added = new Set(related.map(linkKey));
      yield* decidePoint(session, save, {
        point: pointId,
        change: (now) => ({
          ...now,
          title,
          state: "written",
          note,
          page,
          draft,
          links: now.links.map((link) => ({ ...link, added: added.has(linkKey(link.note)) })),
        }),
        decision: writtenDecision({ point, note, page, draft, own, related }),
      });
      return note;
    },
    (effect) => deciding.withPermit(effect),
  );

export const make = Effect.fn("Sessions.makePointDecisions")(function* ({
  load,
  save,
  deciding,
}: PointDeciding) {
  const settings = yield* Settings.Settings;
  const notes = yield* Notes.Notes;
  const passages = yield* Passages.Passages;

  const keepPoint = Effect.fn("Sessions.keepPoint")(
    function* ({ id, point: pointId, title }: PointInput & { readonly title: string }) {
      const session = yield* load(id);
      const { point } = yield* findPoint(session, pointId, ["open"]);
      yield* decidePoint(session, save, {
        point: pointId,
        change: (now) => ({ ...now, title, state: "kept" }),
        decision:
          title === point.title
            ? `Kept ${pointName(point)} to write as a Note.`
            : `Kept ${pointName(point)} to write as a Note, with the title changed to "${title}".`,
      });
    },
    (effect) => deciding.withPermit(effect),
  );

  const dropPoint = Effect.fn("Sessions.dropPoint")(
    function* ({ id, point: pointId }: PointInput) {
      const session = yield* load(id);
      const { point } = yield* findPoint(session, pointId, ["open", "kept"]);
      yield* decidePoint(session, save, {
        point: pointId,
        change: (now) => ({ ...now, state: "dropped" }),
        decision: `Dropped ${pointName(point)}.`,
      });
    },
    (effect) => deciding.withPermit(effect),
  );

  const restorePoint = Effect.fn("Sessions.restorePoint")(
    function* ({ id, point: pointId }: PointInput) {
      const session = yield* load(id);
      const { point } = yield* findPoint(session, pointId, ["dropped"]);
      yield* decidePoint(session, save, {
        point: pointId,
        change: (now) => ({ ...now, state: "open" }),
        decision: `Brought back ${pointName(point)}, to decide on again.`,
      });
    },
    (effect) => deciding.withPermit(effect),
  );

  const addPoint = makeAddPoint({ load, save, deciding });
  const writePoint = makeWritePoint({ load, save, deciding, settings, notes, passages });

  return { keepPoint, dropPoint, restorePoint, addPoint, writePoint };
});
