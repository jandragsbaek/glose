import {
  type BookPassageNotFound,
  NoteNotFound,
  PassageRefused,
  type Card,
  type Confidence,
  type Language,
  type NoteNameTaken,
  openQuestion,
  type PageRefused,
  type Point,
  type PointNotFound,
  type ProposalNotOpen,
  type ReadingList,
  type ReadingListNotFound,
  QuestionNotOpen,
  type Session,
  SessionBusy,
  type SessionEntry,
  type SessionKind,
  SessionNotFound,
  type Source,
  type SourceNotFound,
} from "@glose/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as ChatGpt from "../chatgpt/ChatGpt.ts";
import * as Graph from "../vault/Graph.ts";
import * as ReadingLists from "../vault/ReadingLists.ts";
import * as Sources from "../vault/Sources.ts";
import * as Settings from "../settings/Settings.ts";
import type { InputItem } from "./agent.ts";
import * as PassagePoints from "./passagePoints.ts";
import * as CardDecisions from "./cardDecisions.ts";
import * as CardExtraction from "./cardExtraction.ts";
import * as CardJudging from "./cardJudging.ts";
import * as Extraction from "./extraction.ts";
import { type Live, patch } from "./liveSession.ts";
import * as PageDecisions from "./pageDecisions.ts";
import * as PointDecisions from "./pointDecisions.ts";
import * as Probe from "./probe.ts";
import * as ProbeAnswers from "./probeAnswers.ts";
import * as ReadingReset from "./readingReset.ts";
import * as ReadingListSessions from "./readingListSessions.ts";
import { pointsOf } from "./sessionEntries.ts";
import type { VaultError, SessionRecord } from "./sessionRecord.ts";
import * as SessionStore from "./sessionStore.ts";
import {
  adopt,
  find,
  latestOrNew,
  latestRecord,
  load,
  newSession,
  passageOf,
  type SessionsDeps,
  subjectOf,
} from "./sessionOpening.ts";
import * as SessionTurn from "./sessionTurn.ts";

export class Sessions extends Context.Service<
  Sessions,
  {
    readonly find: (input: {
      readonly kind: SessionKind;
      readonly subject: string;
    }) => Effect.Effect<Session | null, VaultError>;
    readonly start: (input: {
      readonly kind: SessionKind;
      readonly subject: string;
      readonly passage?: string;
    }) => Effect.Effect<Session, SourceNotFound | NoteNotFound | VaultError>;
    readonly watch: (id: string) => Stream.Stream<Session, SessionNotFound | VaultError>;
    readonly send: (input: {
      readonly id: string;
      readonly text: string;
      readonly about?: string;
      readonly judgment?: number;
    }) => Effect.Effect<void, SessionNotFound | SessionBusy | VaultError>;
    readonly retry: (id: string) => Effect.Effect<void, SessionNotFound | SessionBusy | VaultError>;
    readonly stop: (id: string) => Effect.Effect<void>;
    readonly running: Effect.Effect<boolean>;
    readonly closeAll: Effect.Effect<void>;
    readonly sendPassage: (input: {
      readonly id: string;
      readonly passage: string;
    }) => Effect.Effect<void, SessionNotFound | SessionBusy | VaultError>;
    readonly keepProposal: (input: {
      readonly id: string;
      readonly proposal: string;
      readonly question: string;
      readonly answer: string;
    }) => Effect.Effect<Card, SessionNotFound | ProposalNotOpen | VaultError>;
    readonly dropProposal: (input: {
      readonly id: string;
      readonly proposal: string;
    }) => Effect.Effect<void, SessionNotFound | ProposalNotOpen | VaultError>;
    readonly keepPoint: (
      input: PointDecisions.PointInput & { readonly title: string },
    ) => Effect.Effect<void, SessionNotFound | PointNotFound | VaultError>;
    readonly dropPoint: (
      input: PointDecisions.PointInput,
    ) => Effect.Effect<void, SessionNotFound | PointNotFound | VaultError>;
    readonly restorePoint: (
      input: PointDecisions.PointInput,
    ) => Effect.Effect<void, SessionNotFound | PointNotFound | VaultError>;
    readonly addPoint: (input: {
      readonly id: string;
      readonly title: string;
    }) => Effect.Effect<void, SessionNotFound | VaultError>;
    readonly writePoint: (
      input: PointDecisions.PointInput & {
        readonly title: string;
        readonly text: string;
        readonly aiText: boolean;
        readonly page: string | null;
        readonly links: ReadonlyArray<string>;
      },
    ) => Effect.Effect<string, SessionNotFound | PointNotFound | NoteNameTaken | VaultError>;
    readonly answerProbe: (input: {
      readonly id: string;
      readonly question: number;
      readonly reasoning: string;
      readonly answer: string;
      readonly teachMe: boolean;
      readonly choice?: ReadonlyArray<number>;
      readonly confidence?: Confidence;
    }) => Effect.Effect<void, SessionNotFound | SessionBusy | QuestionNotOpen | VaultError>;
    readonly askHint: (input: {
      readonly id: string;
      readonly question: number;
    }) => Effect.Effect<void, SessionNotFound | SessionBusy | QuestionNotOpen | VaultError>;
    readonly finishProbe: (
      id: string,
    ) => Effect.Effect<void, SessionNotFound | SessionBusy | VaultError>;
    readonly goDeeper: (input: {
      readonly source: string;
      readonly passage: string;
    }) => Effect.Effect<
      Session,
      SourceNotFound | PassageRefused | SessionNotFound | SessionBusy | VaultError
    >;
    readonly continueProbe: (
      id: string,
    ) => Effect.Effect<void, SessionNotFound | SessionBusy | VaultError>;
    readonly addPassagePoint: (input: {
      readonly source: string;
      readonly passage: string;
      readonly title: string;
    }) => Effect.Effect<void, SourceNotFound | PassageRefused | VaultError>;
    readonly setAsideSource: (source: string) => Effect.Effect<void, VaultError>;
    readonly forgetSource: (source: string) => Effect.Effect<void, VaultError>;
    readonly setAsideCount: (source: string) => Effect.Effect<number, VaultError>;
    readonly addBookPassagesPoint: (input: {
      readonly source: string;
      readonly passages: ReadonlyArray<string>;
      readonly title: string;
    }) => Effect.Effect<
      { readonly session: string; readonly point: string },
      SourceNotFound | BookPassageNotFound | VaultError
    >;
    readonly startReadingList: (list: ReadingList) => Effect.Effect<Session, VaultError>;
    readonly keepReadingPage: (input: {
      readonly list: string;
      readonly page: string;
    }) => Effect.Effect<
      ReadingList,
      | ReadingListNotFound
      | SessionNotFound
      | ProposalNotOpen
      | PageRefused
      | SourceNotFound
      | VaultError
    >;
    readonly dropReadingPage: (input: {
      readonly list: string;
      readonly page: string;
    }) => Effect.Effect<void, ReadingListNotFound | SessionNotFound | ProposalNotOpen | VaultError>;
    readonly findMorePages: (input: {
      readonly list: string;
      readonly text: string;
    }) => Effect.Effect<void, ReadingListNotFound | SessionNotFound | SessionBusy | VaultError>;
  } & PageDecisions.PageDecisions
>()("glose/sessions/Sessions") {}

interface Opening {
  readonly entries: ReadonlyArray<SessionEntry>;
  readonly items: ReadonlyArray<InputItem>;
}

interface OpeningAsked {
  readonly subject: string;
  readonly passage: string | undefined;
  readonly language: Language;
  readonly source: Source | null;
}

const openingOf = (
  kind: SessionKind,
  { subject, passage, language, source }: OpeningAsked,
): Opening => {
  if (kind === "extraction") return { entries: [], items: [Extraction.kickoff(language)] };
  if (kind === "probe") {
    return {
      entries: [],
      items: [Probe.kickoff(language, source?.readingStart ?? "write", source?.kind ?? "book")],
    };
  }
  return {
    entries: passage === undefined ? [] : [{ _tag: "Passage" as const, text: passage }],
    items: [
      CardExtraction.kickoff(subject, language),
      ...(passage === undefined ? [] : [CardExtraction.passageMessage(passage)]),
    ],
  };
};

const resumeExtraction = Effect.fn("Sessions.resumeExtraction")(function* (
  deps: SessionsDeps,
  waiting: SessionRecord,
  language: Language,
) {
  const session = yield* adopt(deps, waiting);
  yield* deps
    .beginTurn(session, [], [Extraction.kickoff(language)])
    .pipe(Effect.catchTags({ SessionBusy: () => Effect.void }));
  yield* patch(session, (view) => ({
    ...view,
    started: session.items.some(Extraction.isKickoff),
  }));
  return yield* SubscriptionRef.get(session.view);
});

interface StartAsked {
  readonly kind: SessionKind;
  readonly subject: string;
  readonly passage?: string;
}

const start = Effect.fn("Sessions.start")(function* (
  deps: SessionsDeps,
  { kind, subject: asked, passage }: StartAsked,
) {
  const subject = yield* subjectOf(deps, kind, asked);
  const { language } = (yield* deps.settings.get).settings;
  if (kind === "extraction") {
    const waiting = yield* latestRecord(deps, kind, subject);
    if (waiting !== null && !waiting.items.some(Extraction.isKickoff)) {
      return yield* resumeExtraction(deps, waiting, language ?? "en");
    }
  }
  if (kind === "note-research" || kind === "reading-list") {
    return yield* new NoteNotFound({ id: subject });
  }
  const session = yield* newSession(deps, kind, subject);
  const source = kind === "card-extraction" ? null : yield* deps.sources.get(subject);
  const opening = openingOf(kind, { subject, passage, language: language ?? "en", source });
  yield* deps
    .beginTurn(session, opening.entries, opening.items)
    .pipe(Effect.catchTags({ SessionBusy: () => Effect.void }));
  if (kind === "extraction") yield* patch(session, (view) => ({ ...view, started: true }));
  return yield* SubscriptionRef.get(session.view);
});

interface Sent {
  readonly text: string;
  readonly point: Point | undefined;
  readonly judged: number | null;
  readonly open: { readonly number: number } | null;
  readonly entries: ReadonlyArray<SessionEntry>;
}

const sentContent = ({ text, point, judged, open, entries }: Sent) => {
  if (point !== undefined) return Extraction.aboutMessage(point, text);
  if (judged !== null) {
    return Probe.judgmentMessage(judged, text, openQuestion(entries)?.number ?? null);
  }
  if (open !== null) return Probe.openMessage(open.number, text);
  return text;
};

interface SendAsked {
  readonly id: string;
  readonly text: string;
  readonly about?: string;
  readonly judgment?: number;
}

const send = Effect.fn("Sessions.send")(function* (
  deps: SessionsDeps,
  { id, text, about, judgment }: SendAsked,
) {
  const session = yield* load(deps, id);
  const view = yield* SubscriptionRef.get(session.view);
  const point = pointsOf(view.entries).find((other) => other.id === about);
  const judged =
    view.kind === "probe" &&
    judgment !== undefined &&
    view.entries.some((entry) => entry._tag === "ProbeJudgment" && entry.question === judgment)
      ? judgment
      : null;
  const open = view.kind === "probe" && judged === null ? openQuestion(view.entries) : null;
  const question = judged ?? open?.number ?? null;
  yield* deps.beginTurn(
    session,
    [
      {
        _tag: "UserMessage",
        text,
        ...(point === undefined ? {} : { about: point.id }),
        ...(question === null ? {} : { question }),
      },
    ],
    [
      {
        type: "message",
        role: "user",
        content: sentContent({ text, point, judged, open, entries: view.entries }),
      },
    ],
  );
});

interface DeeperAsked {
  readonly source: string;
  readonly passage: string;
}

const goDeeper = Effect.fn("Sessions.goDeeper")(function* (
  deps: SessionsDeps,
  { source: asked, passage: id }: DeeperAsked,
) {
  const source = yield* deps.sources.get(asked);
  const passage = yield* passageOf(deps, source.id, id);
  const { language } = (yield* deps.settings.get).settings;
  const existing = yield* latestRecord(deps, "probe", source.id);
  const session =
    existing === null ? yield* newSession(deps, "probe", source.id) : yield* adopt(deps, existing);
  const view = yield* SubscriptionRef.get(session.view);
  if (view.working) return yield* new SessionBusy({ id: view.id });
  const focus = { _tag: "ProbeFocus" as const, paragraph: passage.n, text: passage.text };
  if (openQuestion(view.entries) !== null) return yield* new SessionBusy({ id: view.id });
  yield* deps.beginTurn(
    session,
    [focus],
    [
      ...(existing === null ? [Probe.readingKickoff(language ?? "en")] : []),
      {
        type: "message",
        role: "user",
        content: Probe.focusMessage({
          paragraph: passage.n,
          text: passage.text,
          words: passage.words,
        }),
      },
    ],
  );
  return yield* SubscriptionRef.get(session.view);
});

const sessionMethods = (deps: SessionsDeps, turns: FiberMap.FiberMap<string>) => ({
  find: (input: Parameters<typeof find>[1]) => find(deps, input),
  start: (input: StartAsked) => start(deps, input),
  watch: (id: string) =>
    Stream.unwrap(Effect.map(load(deps, id), (session) => SubscriptionRef.changes(session.view))),
  send: (input: SendAsked) => send(deps, input),
  retry: Effect.fn("Sessions.retry")(function* (id: string) {
    yield* deps.beginTurn(yield* load(deps, id), [], []);
  }),
  stop: (id: string) => FiberMap.remove(turns, id),
  running: FiberMap.size(turns).pipe(Effect.map((size) => size > 0)),
  closeAll: FiberMap.clear(turns).pipe(Effect.andThen(Effect.sync(() => deps.live.clear()))),
  sendPassage: Effect.fn("Sessions.sendPassage")(function* (input: {
    readonly id: string;
    readonly passage: string;
  }) {
    yield* deps.beginTurn(
      yield* load(deps, input.id),
      [{ _tag: "Passage", text: input.passage }],
      [CardExtraction.passageMessage(input.passage)],
    );
  }),
  goDeeper: (input: DeeperAsked) => goDeeper(deps, input),
  continueProbe: Effect.fn("Sessions.continueProbe")(function* (id: string) {
    yield* deps.beginTurn(
      yield* load(deps, id),
      [{ _tag: "ProbeFocusDone", paragraph: 0 }],
      [Probe.continueMessage],
    );
  }),
});

const sessionsDeps = Effect.gen(function* () {
  const settings = yield* Settings.Settings;
  const sources = yield* Sources.Sources;
  const graph = yield* Graph.Graph;
  const chatGpt = yield* ChatGpt.ChatGpt;
  const live = new Map<string, Live>();
  const loading = yield* Semaphore.make(1);
  const deciding = yield* Semaphore.make(1);
  const turns = yield* FiberMap.make<string>();
  yield* chatGpt.beforeSignOut(FiberMap.clear(turns));
  const store = yield* SessionStore.make;
  const { save, readRecords } = store;
  const { propose, pendingProposals } = yield* CardJudging.make({ turns, save });
  const { beginTurn } = yield* SessionTurn.make({ live, turns, save, readRecords, propose });
  const deps: SessionsDeps = {
    settings,
    sources,
    graph,
    live,
    loading,
    store,
    pendingProposals,
    beginTurn,
  };
  return { deps, deciding, turns };
});

export const make = Effect.gen(function* () {
  const readingLists = yield* ReadingLists.ReadingLists;
  const { deps, deciding, turns } = yield* sessionsDeps;
  const { settings, live, store, beginTurn } = deps;
  const { save } = store;
  const sessionLoad = (id: string) => load(deps, id);
  const cardDecisions = yield* CardDecisions.make({ load: sessionLoad, save, deciding });
  const pointDecisions = yield* PointDecisions.make({ load: sessionLoad, save, deciding });
  const readingReset = ReadingReset.make({ live, turns, deciding, store });
  const probeAnswers = ProbeAnswers.make({ load: sessionLoad, save, deciding, beginTurn });
  const pageDecisions = yield* PageDecisions.make({
    load: sessionLoad,
    save,
    deciding,
    beginTurn,
    open: (subject) => latestOrNew(deps, "note-research", subject),
  });
  const passagePoints = yield* PassagePoints.make({
    open: (source) => latestOrNew(deps, "extraction", source),
    save,
    deciding,
    passageOf: (source, id) => passageOf(deps, source, id),
  });
  const readingListSessions = ReadingListSessions.make({
    settings,
    readingLists,
    latestRecord: (kind, subject) => latestRecord(deps, kind, subject),
    newSession: (kind, subject) => newSession(deps, kind, subject),
    adopt: (record) => adopt(deps, record),
    beginTurn,
    pageDecisions,
  });
  return Sessions.of({
    ...sessionMethods(deps, turns),
    ...cardDecisions,
    ...pointDecisions,
    ...pageDecisions,
    ...probeAnswers,
    addPassagePoint: passagePoints.addPassagePoint,
    ...readingReset,
    addBookPassagesPoint: passagePoints.addBookPassagesPoint,
    ...readingListSessions,
  });
});

export const layer = Layer.effect(Sessions, make);
