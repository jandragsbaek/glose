import {
  type ExtendNote,
  type FoundPage,
  isDraftId,
  NoteNotFound,
  sameFileName,
  toFileName,
  linkKey,
  PageRefused,
  ProposalNotOpen,
  type NoteQuote,
  type Reading,
  readingMinutes,
  type ResearchAsk,
  type SessionBusy,
  type SessionEntry,
  SessionNotFound,
  StorageError,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as Notes from "../vault/Notes.ts";
import * as Sources from "../vault/Sources.ts";
import * as WebPages from "../research/WebPages.ts";
import * as Settings from "../settings/Settings.ts";
import type { InputItem } from "./agent.ts";
import { footnoteDefined, withResearch } from "./researchFiles.ts";
import { type Live, type Load, patch } from "./liveSession.ts";
import {
  footnotesOf,
  importCited,
  listedSource,
  prepare,
  prepareCited,
  quoteKey,
} from "./pageSources.ts";
import { kickoff, pageLabel, pagesOf, restartMessage, setPage } from "./research.ts";
import type { VaultError } from "./sessionRecord.ts";
import type { SessionStore } from "./sessionStore.ts";

export { footnoteOf, linkSafe, sourceOfPage, withResearch } from "./researchFiles.ts";

interface PageDeciding {
  readonly load: Load;
  readonly save: SessionStore["save"];
  readonly deciding: Semaphore.Semaphore;
  readonly beginTurn: BeginTurn;
  readonly open: (subject: string) => Effect.Effect<Live, VaultError>;
}

interface PageDeps extends PageDeciding {
  readonly settings: Settings.Settings["Service"];
  readonly notes: Notes.Notes["Service"];
  readonly sources: Sources.Sources["Service"];
  readonly webPages: WebPages.WebPages["Service"];
}

interface PageDecision {
  readonly id: string;
  readonly page: string;
  readonly state: "kept" | "dropped";
  readonly states: ReadonlyArray<FoundPage["state"]>;
}

interface NewNote {
  readonly title: string;
  readonly text: string;
  readonly session: string | null;
  readonly restsOn: string | null;
  readonly quotes: ReadonlyArray<NoteQuote>;
  readonly links: ReadonlyArray<string>;
}

interface ResearchAsked {
  readonly draft: string;
  readonly ask: ResearchAsk;
  readonly title: string;
  readonly text: string;
  readonly question: string;
  readonly notes: ReadonlyArray<string>;
}

const openPage = Effect.fn("Sessions.openPage")(function* (
  load: Load,
  { id, page: pageId, states }: PageDecision,
) {
  const session = yield* load(id);
  const view = yield* SubscriptionRef.get(session.view);
  const page = pagesOf(view.entries).find((other) => other.id === pageId);
  if (page === undefined || !states.includes(page.state)) {
    return yield* new ProposalNotOpen({ id, proposal: pageId });
  }
  return { session, view, page };
});

const decide = Effect.fn("Sessions.decidePage")(function* (
  { load, save }: PageDeps,
  decision: PageDecision,
) {
  const { page: pageId, state } = decision;
  const { session, view, page } = yield* openPage(load, decision);
  if (page.state !== state) {
    const label = view.kind === "reading-list" ? `page ${page.id.slice(1)}` : pageLabel(page);
    session.decisions.push(state === "kept" ? `Kept ${label}.` : `Dropped ${label}.`);
    yield* patch(session, (now) => ({ ...now, entries: setPage(now.entries, pageId, { state }) }));
    yield* save(session);
  }
});

const keptPages = Effect.fn("Sessions.keptPages")(function* (load: Load, id: string | null) {
  if (id === null) return { session: null, kept: [] as ReadonlyArray<FoundPage> };
  const session: Live = yield* load(id);
  const view = yield* SubscriptionRef.get(session.view);
  if (view.kind !== "note-research") return yield* new SessionNotFound({ id });
  return { session, kept: pagesOf(view.entries).filter((page) => page.state === "kept") };
});

const relatedNotes = Effect.fn("Sessions.relatedNotes")(function* (
  notes: Notes.Notes["Service"],
  links: ReadonlyArray<string>,
) {
  const linked = yield* notes.named(links);
  const names = new Map(
    linked.filter((node) => node.kind !== "source").map((node) => [linkKey(node.id), node.id]),
  );
  return [...new Set(links.flatMap((link) => names.get(linkKey(link)) ?? []))];
});

const keptQuote = (page: FoundPage, quote: NoteQuote) =>
  page.quotes.some((other) => quoteKey(other) === quoteKey(quote));

const pagesForNote = Effect.fn("Sessions.pagesForNote")(function* (
  kept: ReadonlyArray<FoundPage>,
  input: NewNote,
) {
  const byId = new Map(kept.map((page) => [page.id, page]));
  const used = [
    ...new Set([
      ...(input.restsOn === null ? [] : [input.restsOn]),
      ...input.quotes.map((quote) => quote.page),
    ]),
  ];
  const pages: Array<FoundPage> = [];
  for (const id of used) {
    const page = byId.get(id);
    if (page === undefined) return yield* new PageRefused({ page: id, reason: "not-kept" });
    pages.push(page);
  }
  for (const quote of input.quotes) {
    const page = byId.get(quote.page);
    if (page === undefined || !keptQuote(page, quote)) {
      return yield* new PageRefused({ page: quote.page, reason: "quote-gone" });
    }
  }
  return pages;
});

const pagesForExtension = Effect.fn("Sessions.pagesForExtension")(function* (
  kept: ReadonlyArray<FoundPage>,
  input: ExtendNote,
) {
  const byId = new Map(kept.map((page) => [page.id, page]));
  const pages = new Map<string, FoundPage>();
  const labels = new Set<string>();
  for (const quote of input.quotes) {
    const page = byId.get(quote.page);
    if (page === undefined) {
      return yield* new PageRefused({ page: quote.page, reason: "not-kept" });
    }
    if (!keptQuote(page, quote)) {
      return yield* new PageRefused({ page: quote.page, reason: "quote-gone" });
    }
    if (
      !/^q\d+$/u.test(quote.label) ||
      labels.has(quote.label) ||
      footnoteDefined(input.note.body, quote.label)
    ) {
      return yield* new StorageError({ detail: `The footnote [^${quote.label}] is taken.` });
    }
    labels.add(quote.label);
    pages.set(page.id, page);
  }
  return [...pages.values()];
});

const savedDecision = (name: string, sourceIds: ReadonlyMap<string, string>) =>
  `Saved the Note [[${name}]] in their own words${
    sourceIds.size === 0
      ? ", with no Source"
      : `; the kept pages it uses are now the Sources ${[...sourceIds.values()].map((id) => `[[${id}]]`).join(", ")}`
  }.`;

const extendedDecision = (cited: number) => {
  if (cited === 0) return "Saved the Note with their new words.";
  return `Saved the Note with their new words, citing ${cited === 1 ? "1 kept page" : `${cited} kept pages`}.`;
};

const recordDecision = Effect.fn("Sessions.recordNoteDecision")(function* (
  { save }: PageDeps,
  session: Live | null,
  decision: string,
) {
  if (session === null) return;
  session.decisions.push(decision);
  yield* save(session).pipe(
    Effect.catch((error) => Effect.logWarning("The research Session was not saved", error)),
  );
});

const makeCreateNote = (deps: PageDeps) =>
  Effect.fn("Sessions.createNote")(
    function* (input: NewNote) {
      const { notes, sources, settings } = deps;
      yield* notes.checkName(input.title);
      const { session, kept } = yield* keptPages(deps.load, input.session);
      const pages = yield* pagesForNote(kept, input);
      const prepared = yield* prepareCited(deps, pages, input.quotes);
      const noteName = yield* notes.checkName(input.title);
      const sourceIds = yield* importCited(sources, noteName, prepared);
      const related = yield* relatedNotes(notes, input.links);
      const { language } = (yield* settings.get).settings;
      const footnotes = yield* footnotesOf(
        { prepared, sourceIds },
        input.quotes.map((quote, index) => ({ ...quote, label: `q${index + 1}` })),
      );
      const name = yield* notes.create({
        title: input.title,
        source: input.restsOn === null ? null : (sourceIds.get(input.restsOn) ?? null),
        page: null,
        text: input.text,
        draft: null,
        aiTitle: false,
        related,
        language: language ?? "en",
        footnotes,
      });
      yield* recordDecision(deps, session, savedDecision(name, sourceIds));
      return name;
    },
    (effect) => deps.deciding.withPermit(effect),
  );

const findNote = Effect.fn("Sessions.findNote")(function* (
  notes: Notes.Notes["Service"],
  name: string,
) {
  const [node] = (yield* notes.named([name])).filter(
    (other) => other.kind === "note" && linkKey(other.id) === linkKey(name),
  );
  return node?.id ?? null;
});

const savedNote = Effect.fn("Sessions.savedNote")(function* (
  notes: Notes.Notes["Service"],
  name: string,
) {
  const id = yield* findNote(notes, name);
  if (id === null) return yield* new NoteNotFound({ id: name });
  return id;
});

const makeStartResearch = ({ settings, notes, open, beginTurn }: PageDeps) =>
  Effect.fn("Sessions.startResearch")(function* (asked: ResearchAsked) {
    const { language } = (yield* settings.get).settings;
    const saved = yield* findNote(notes, asked.draft);
    if (saved === null && !isDraftId(asked.draft)) {
      return yield* new NoteNotFound({ id: asked.draft });
    }
    const extending = saved !== null;
    const subject = saved ?? asked.draft;
    const input = extending
      ? {
          ...asked,
          draft: subject,
          ask: asked.ask === "bridge" ? "learn" : asked.ask,
          text: "",
          notes: [],
        }
      : asked;
    const session = yield* open(subject);
    const view = yield* SubscriptionRef.get(session.view);
    const first = !view.entries.some((entry) => entry._tag === "ResearchStart");
    yield* beginTurn(
      session,
      [
        {
          _tag: "ResearchStart",
          ask: input.ask,
          title: input.title,
          ...(input.text === "" ? {} : { text: input.text }),
          question: input.question,
          notes: input.notes,
        },
      ],
      [first ? kickoff(input, language ?? "en", extending) : restartMessage(input, extending)],
    );
    return yield* SubscriptionRef.get(session.view);
  });

const makeExtendNote = (deps: PageDeps) =>
  Effect.fn("Sessions.extendNote")(
    function* (input: ExtendNote) {
      const { notes, sources, settings } = deps;
      const id = yield* savedNote(notes, input.note.id);
      if (!sameFileName(toFileName(input.note.title), id)) yield* notes.checkName(input.note.title);
      const { session, kept } = yield* keptPages(deps.load, input.session);
      const pages = yield* pagesForExtension(kept, input);
      const prepared = yield* prepareCited(deps, pages, input.quotes);
      const sourceIds = yield* importCited(sources, toFileName(input.note.title), prepared);
      const related = yield* relatedNotes(notes, input.links);
      const { language } = (yield* settings.get).settings;
      const footnotes = yield* footnotesOf({ prepared, sourceIds }, input.quotes);
      const body = withResearch(input.note.body, {
        footnotes,
        related,
        language: language ?? "en",
      });
      const name = yield* notes.save({ ...input.note, id, body });
      yield* recordDecision(deps, session, extendedDecision(sourceIds.size));
      return name;
    },
    (effect) => deps.deciding.withPermit(effect),
  );

const makeKeepForList = (deps: PageDeps) =>
  Effect.fn("Sessions.keepForList")(
    function* <E>(
      session: Live,
      pageId: string,
      addReading: (reading: Reading) => Effect.Effect<unknown, E>,
    ) {
      const { sources, save } = deps;
      const view = yield* SubscriptionRef.get(session.view);
      const page = pagesOf(view.entries).find((other) => other.id === pageId);
      if (view.kind !== "reading-list" || page === undefined) {
        return yield* new ProposalNotOpen({ id: view.id, proposal: pageId });
      }
      const place = page.place ?? "core";
      const today = new Date(yield* Clock.currentTimeMillis).toISOString().slice(0, 10);
      const library = (yield* sources.list).filter(
        (other) => other.kind === "article" && other.hasText,
      );
      const prepared = yield* prepare(deps, page, { quotes: [], today, library });
      const source = yield* listedSource(deps, prepared);
      const minutes =
        page.minutes ??
        readingMinutes(
          prepared.details.markdown === ""
            ? yield* sources.articleText(source).pipe(Effect.orElseSucceed(() => ""))
            : prepared.details.markdown,
        );
      const reading: Reading = { source, place, minutes };
      yield* addReading(reading);
      if (page.state !== "kept") session.decisions.push(`Kept page ${page.id.slice(1)}.`);
      yield* patch(session, (now) => ({
        ...now,
        entries: setPage(now.entries, pageId, { state: "kept", source }),
      }));
      yield* save(session);
      return reading;
    },
    (effect) => deps.deciding.withPermit(effect),
  );

export const make = Effect.fn("Sessions.makePageDecisions")(function* (input: PageDeciding) {
  const deps: PageDeps = {
    ...input,
    settings: yield* Settings.Settings,
    notes: yield* Notes.Notes,
    sources: yield* Sources.Sources,
    webPages: yield* WebPages.WebPages,
  };
  const { deciding } = deps;
  return {
    keepForList: makeKeepForList(deps),
    dropForList: (session: Live, pageId: string) =>
      Effect.flatMap(SubscriptionRef.get(session.view), (view) =>
        deciding.withPermit(
          decide(deps, {
            id: view.id,
            page: pageId,
            state: "dropped",
            states: ["open", "dropped"],
          }),
        ),
      ),
    startResearch: makeStartResearch(deps),
    keepPage: ({ id, page }: { readonly id: string; readonly page: string }) =>
      deciding.withPermit(
        decide(deps, { id, page, state: "kept", states: ["open", "dropped", "kept"] }),
      ),
    dropPage: ({ id, page }: { readonly id: string; readonly page: string }) =>
      deciding.withPermit(
        decide(deps, { id, page, state: "dropped", states: ["open", "kept", "dropped"] }),
      ),
    createNote: makeCreateNote(deps),
    extendNote: makeExtendNote(deps),
  };
});

export type BeginTurn = (
  session: Live,
  entries: ReadonlyArray<SessionEntry>,
  items: ReadonlyArray<InputItem>,
) => Effect.Effect<void, SessionBusy | VaultError>;

export type PageDecisions = Effect.Success<ReturnType<typeof make>>;
