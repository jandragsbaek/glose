import {
  linkKey,
  type Point,
  type PointLink,
  type Session,
  SessionBusy,
  type SessionEntry,
  type SessionProblem,
} from "@glose/contracts";
import * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";
import * as FiberMap from "effect/FiberMap";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as Cards from "../cards/Cards.ts";
import * as ChatGpt from "../chatgpt/ChatGpt.ts";
import { Responses, type ResponsesError } from "../chatgpt/Responses.ts";
import * as Graph from "../vault/Graph.ts";
import * as Passages from "../vault/Passages.ts";
import * as Sources from "../vault/Sources.ts";
import * as WebPages from "../research/WebPages.ts";
import { type InputItem, runTurn, type Turn, type WebSearch } from "./agent.ts";
import * as CardExtraction from "./cardExtraction.ts";
import type { CardJudging } from "./cardJudging.ts";
import * as Extraction from "./extraction.ts";
import { addPoints, changeNumbered, type Live, patch } from "./liveSession.ts";
import * as Probe from "./probe.ts";
import * as Research from "./research.ts";
import { READING_LIST_INSTRUCTIONS } from "./readingListResearch.ts";
import * as ResearchLinks from "./researchLinks.ts";
import { pointsOf } from "./sessionEntries.ts";
import type { SessionStore } from "./sessionStore.ts";

const problemOf = (error: ResponsesError): SessionProblem => {
  switch (error.code) {
    case "subscription_sharing_usage_limit_exceeded":
      return "usage-limit";
    case "subscription_sharing_user_not_eligible":
      return "not-eligible";
    case "subscription_sharing_invalid_user":
      return "not-connected";
    case "subscription_sharing_usage_unavailable":
    case "subscription_sharing_user_unavailable":
      return "unavailable";
    case null:
      break;
  }
  if (error.status === 429) return "usage-limit";
  if (error.status === 401) return "not-connected";
  if (error.status === null || error.status >= 500) return "unavailable";
  return "failed";
};

interface TurnSessions {
  readonly live: ReadonlyMap<string, Live>;
  readonly turns: FiberMap.FiberMap<string>;
  readonly save: SessionStore["save"];
  readonly readRecords: SessionStore["readRecords"];
  readonly propose: CardJudging["propose"];
}

interface TurnDeps extends TurnSessions {
  readonly sources: Sources.Sources["Service"];
  readonly graph: Graph.Graph["Service"];
  readonly passages: Passages.Passages["Service"];
  readonly cards: Cards.Cards["Service"];
  readonly chatGpt: ChatGpt.ChatGpt["Service"];
  readonly responses: Responses["Service"];
  readonly webPages: WebPages.WebPages["Service"];
  readonly summaries: { on: boolean };
}

type Rules = Pick<Turn, "instructions" | "tools" | "webSearch"> &
  Partial<Pick<Turn, "maxRounds" | "onOutput">>;

const probeOf = ({ live, readRecords }: TurnDeps, subject: string) =>
  readRecords.pipe(
    Effect.flatMap((records) => {
      const [latest] = records
        .filter((record) => record.kind === "probe" && linkKey(record.subject) === linkKey(subject))
        .sort((a, b) => b.created - a.created);
      if (latest === undefined) return Effect.succeed(null);
      const running = live.get(latest.id);
      return running === undefined
        ? Effect.succeed(latest.entries)
        : SubscriptionRef.get(running.view).pipe(Effect.map((view) => view.entries));
    }),
    Effect.orElseSucceed(() => null),
  );

const appendEntries = (session: Live, entries: ReadonlyArray<SessionEntry>) =>
  SubscriptionRef.modify(session.view, (view) => {
    const before = view.entries.length;
    return [before, { ...view, entries: [...view.entries, ...entries] }];
  });

const webSearchOf = (session: Live, entries: ReadonlyArray<SessionEntry>): WebSearch | null => {
  if (entries.some((entry) => entry._tag === "WebSearchOff")) return null;
  return {
    onRefused: patch(session, (view) => ({
      ...view,
      entries: [...view.entries, { _tag: "WebSearchOff" }],
    })).pipe(Effect.as([Research.webSearchOffMessage])),
  };
};

const proposePages = (session: Live) => (proposed: ReadonlyArray<Research.ProposedPage>) =>
  SubscriptionRef.modify(session.view, (view) => {
    const before = Research.pagesOf(view.entries).length;
    const pages = proposed.map((page, index) => ({
      ...page,
      id: `w${before + index + 1}`,
      state: "open" as const,
    }));
    return [
      pages.map((page) => page.id),
      { ...view, entries: [...view.entries, { _tag: "FoundPages" as const, pages }] },
    ];
  });

interface ResearchTurn {
  readonly entries: ReadonlyArray<SessionEntry>;
  readonly purpose: "note" | "reading-list";
}

const researchRules = (
  { sources, webPages }: TurnDeps,
  session: Live,
  { entries, purpose }: ResearchTurn,
): Rules => {
  const known = Research.knownAddresses(session.items);
  return {
    instructions: purpose === "reading-list" ? READING_LIST_INSTRUCTIONS : Research.INSTRUCTIONS,
    webSearch: webSearchOf(session, entries),
    maxRounds: Research.MAX_ROUNDS,
    onOutput: (output: ReadonlyArray<unknown>) => Research.addKnown(known, output),
    tools: Research.tools({
      purpose,
      known: (url) => Research.isKnown(known, url),
      remember: (url) => Research.addAddress(known, url),
      webPages,
      sources: sources.list.pipe(Effect.orElseSucceed(() => [])),
      articleText: (id) => sources.articleText(id).pipe(Effect.orElseSucceed(() => null)),
      pages: SubscriptionRef.get(session.view).pipe(
        Effect.map((view) => Research.pagesOf(view.entries)),
      ),
      propose: proposePages(session),
    }),
  };
};

interface LinksTurn {
  readonly token: Redacted.Redacted;
  readonly model: string;
}

const findLinks = Effect.fn("Sessions.findLinks")(function* (
  { graph, responses }: TurnDeps,
  session: Live,
  { token, model }: LinksTurn,
) {
  const { entries } = yield* SubscriptionRef.get(session.view);
  const view = yield* graph.read.pipe(Effect.orElseSucceed(() => null));
  if (view === null || !view.nodes.some((node) => node.kind !== "source")) return;
  yield* runTurn({
    token,
    model,
    instructions: ResearchLinks.LINK_INSTRUCTIONS,
    tools: ResearchLinks.linkTools({
      graph,
      proposeLinks: (links) =>
        appendEntries(session, [{ _tag: "ResearchLinks", links }]).pipe(Effect.asVoid),
    }),
    items: [ResearchLinks.linksKickoff(entries)],
    onDelta: () => Effect.void,
    onEntry: (entry) =>
      entry._tag === "ToolUse"
        ? patch(session, (now) => ({ ...now, entries: [...now.entries, entry] }))
        : Effect.void,
    onItems: () => Effect.void,
    summaries: false,
    onSummariesRefused: Effect.void,
  }).pipe(
    Effect.provideService(Responses, responses),
    Effect.catch((error) => Effect.logWarning("Finding Links for a new Note failed", error)),
  );
});

const withLinks =
  (links: ReadonlyArray<PointLink>) =>
  (point: Point): Point => {
    const known = new Set(point.links.map((link) => linkKey(link.note)));
    const fresh = links.filter((link) => !known.has(linkKey(link.note)));
    return {
      ...point,
      links: [...point.links, ...fresh].slice(0, Extraction.MAX_LINKS),
    };
  };

const extractionRules = (deps: TurnDeps, session: Live, subject: string): Rules => ({
  instructions: Extraction.INSTRUCTIONS,
  tools: Extraction.tools({
    sources: deps.sources,
    graph: deps.graph,
    passages: deps.passages,
    source: subject,
    points: SubscriptionRef.get(session.view).pipe(Effect.map((view) => pointsOf(view.entries))),
    propose: (proposed) =>
      addPoints(
        session,
        proposed.map((point) => ({ ...point, state: "open" as const, note: null })),
      ).pipe(Effect.map((points) => points.map(Extraction.numberOf))),
    addLinks: (number, links) =>
      changeNumbered(session, { number, states: ["open", "kept"], change: withLinks(links) }),
    setDraft: (number, text) =>
      changeNumbered(session, {
        number,
        states: ["open", "kept"],
        change: (point) => ({ ...point, state: "kept", draft: text }),
      }),
    probe: probeOf(deps, subject),
    probeSummary: Probe.forExtraction,
    probeWords: Probe.userWords,
  }),
  webSearch: null,
});

const probeRules = ({ sources, graph }: TurnDeps, session: Live, subject: string): Rules => ({
  instructions: Probe.INSTRUCTIONS,
  tools: Probe.tools({
    sources,
    graph,
    source: subject,
    update: (change) =>
      SubscriptionRef.modify(session.view, (view) => {
        const [result, entries] = change(view.entries);
        return [result, { ...view, entries }];
      }),
  }),
  webSearch: null,
});

const cardExtractionRules = (deps: TurnDeps, session: Live, subject: string): Rules => ({
  instructions: CardExtraction.INSTRUCTIONS,
  tools: CardExtraction.tools({
    graph: deps.graph,
    cards: deps.cards,
    note: subject,
    propose: deps.propose(session),
  }),
  webSearch: null,
});

const rulesOf = (deps: TurnDeps, session: Live, { kind, subject, entries }: Session): Rules => {
  if (kind === "note-research") return researchRules(deps, session, { entries, purpose: "note" });
  if (kind === "reading-list") {
    return researchRules(deps, session, { entries, purpose: "reading-list" });
  }
  if (kind === "extraction") return extractionRules(deps, session, subject);
  if (kind === "probe") return probeRules(deps, session, subject);
  return cardExtractionRules(deps, session, subject);
};

type TurnError = "no-model" | ChatGpt.ChatGptUnavailable | ResponsesError;

const turnProblem = (error: TurnError): SessionProblem => {
  if (error === "no-model") return "not-eligible";
  if (error._tag === "ChatGptUnavailable") return error.reason;
  return problemOf(error);
};

const wantsLinks = (before: Session, after: Session) =>
  after.kind === "note-research" &&
  (Research.pagesOf(after.entries).length > Research.pagesOf(before.entries).length ||
    (Research.linksOf(after.entries).length === 0 &&
      before.entries.at(-1)?._tag === "ResearchStart"));

const endTurn = Effect.fn("Sessions.endTurn")(function* ({ save }: TurnDeps, session: Live) {
  const { draft } = yield* SubscriptionRef.get(session.view);
  if (draft !== "") {
    session.items = [
      ...session.items,
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: draft }],
      },
    ];
  }
  yield* patch(session, (view) => ({
    ...view,
    entries: draft === "" ? view.entries : [...view.entries, { _tag: "AiMessage", text: draft }],
    working: false,
    draft: "",
  }));
  yield* save(session);
});

const failTurn = (session: Live, error: TurnError) => {
  const problem = turnProblem(error);
  return Effect.logWarning("Session turn failed", error).pipe(
    Effect.andThen(patch(session, (view) => ({ ...view, problem }))),
  );
};

const runSessionTurn = Effect.fn("Sessions.runTurn")(
  function* (deps: TurnDeps, session: Live) {
    const { chatGpt, responses, save, summaries } = deps;
    const before = yield* SubscriptionRef.get(session.view);
    const rules = rulesOf(deps, session, before);
    const token = yield* chatGpt.accessToken;
    const [model] = yield* responses.models(token);
    if (model === undefined) return yield* Effect.fail("no-model" as const);
    yield* patch(session, (view) => ({ ...view, model: model.slug }));
    yield* runTurn({
      token,
      model: model.slug,
      ...rules,
      items: session.items,
      onDelta: (delta) => patch(session, (view) => ({ ...view, draft: view.draft + delta })),
      onEntry: (entry) =>
        patch(session, (view) => ({
          ...view,
          entries: [...view.entries, entry],
          draft: entry._tag === "AiMessage" ? "" : view.draft,
        })),
      onItems: (items) =>
        Effect.suspend(() => {
          session.items = items;
          return save(session).pipe(Effect.ignore);
        }),
      summaries: summaries.on,
      onSummariesRefused: Effect.sync(() => {
        summaries.on = false;
      }),
    }).pipe(Effect.provideService(Responses, responses));
    const after = yield* SubscriptionRef.get(session.view);
    if (wantsLinks(before, after)) yield* findLinks(deps, session, { token, model: model.slug });
    return undefined;
  },
  (effect, deps, session) =>
    effect.pipe(
      Effect.catch((error) => failTurn(session, error)),
      Effect.ensuring(endTurn(deps, session).pipe(Effect.ignore)),
    ),
);

const decisionsMessageOf = (kind: Session["kind"], decisions: ReadonlyArray<string>) => {
  if (kind === "extraction") return Extraction.decisionsMessage(decisions);
  if (kind === "note-research" || kind === "reading-list") {
    return Research.decisionsMessage(decisions);
  }
  return CardExtraction.decisionsMessage(decisions);
};

interface TurnStart {
  readonly entries: ReadonlyArray<SessionEntry>;
  readonly items: ReadonlyArray<InputItem>;
}

const claimTurn = Effect.fn("Sessions.claimTurn")(function* (
  session: Live,
  entries: ReadonlyArray<SessionEntry>,
) {
  const started = yield* SubscriptionRef.modify(session.view, (view) =>
    view.working
      ? [false, view]
      : [
          true,
          {
            ...view,
            working: true,
            problem: null,
            draft: "",
            entries: [...view.entries, ...entries],
          },
        ],
  );
  const { id } = yield* SubscriptionRef.get(session.view);
  if (!started) return yield* new SessionBusy({ id });
  return id;
});

const beginTurn = Effect.fn("Sessions.beginTurn")(function* (
  deps: TurnDeps,
  session: Live,
  { entries, items }: TurnStart,
) {
  const id = yield* claimTurn(session, entries);
  const { kind } = yield* SubscriptionRef.get(session.view);
  const decisions =
    session.decisions.length === 0 ? [] : [decisionsMessageOf(kind, session.decisions)];
  session.decisions = [];
  session.items = [...session.items, ...decisions, ...items];
  yield* deps.save(session);
  yield* FiberMap.run(deps.turns, id, runSessionTurn(deps, session));
});

export const make = Effect.fn("Sessions.makeSessionTurn")(function* (sessions: TurnSessions) {
  const deps: TurnDeps = {
    ...sessions,
    sources: yield* Sources.Sources,
    graph: yield* Graph.Graph,
    passages: yield* Passages.Passages,
    cards: yield* Cards.Cards,
    chatGpt: yield* ChatGpt.ChatGpt,
    responses: yield* Responses,
    webPages: yield* WebPages.WebPages,
    summaries: { on: true },
  };
  return {
    beginTurn: (
      session: Live,
      entries: ReadonlyArray<SessionEntry>,
      items: ReadonlyArray<InputItem>,
    ) => beginTurn(deps, session, { entries, items }),
  };
});
