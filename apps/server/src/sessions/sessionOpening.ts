import {
  isDraftId,
  NoteNotFound,
  parseArticle,
  PassageRefused,
  linkKey,
  type SessionKind,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as NodeCrypto from "node:crypto";

import type * as Graph from "../vault/Graph.ts";
import type * as Sources from "../vault/Sources.ts";
import type * as Settings from "../settings/Settings.ts";
import type * as CardJudging from "./cardJudging.ts";
import type { Live } from "./liveSession.ts";
import type { BeginTurn } from "./pageDecisions.ts";
import { type SessionRecord, viewOf } from "./sessionRecord.ts";
import type { SessionStore } from "./sessionStore.ts";

export interface SessionsDeps {
  readonly settings: Settings.Settings["Service"];
  readonly sources: Sources.Sources["Service"];
  readonly graph: Graph.Graph["Service"];
  readonly live: Map<string, Live>;
  readonly loading: Semaphore.Semaphore;
  readonly store: SessionStore;
  readonly pendingProposals: CardJudging.CardJudging["pendingProposals"];
  readonly beginTurn: BeginTurn;
}

export const adopt = Effect.fn("Sessions.adopt")(function* (
  { live, pendingProposals }: SessionsDeps,
  record: SessionRecord,
) {
  const existing = live.get(record.id);
  if (existing !== undefined) {
    yield* pendingProposals(existing, ["off", "failed"]);
    return existing;
  }
  const session: Live = {
    view: yield* SubscriptionRef.make(viewOf(record)),
    items: record.items,
    decisions: [...(record.decisions ?? [])],
  };
  live.set(record.id, session);
  yield* pendingProposals(session, ["pending", "off", "failed"]);
  return session;
});

export const load = Effect.fn("Sessions.load")(
  function* (deps: SessionsDeps, id: string) {
    const existing = deps.live.get(id);
    if (existing !== undefined) return existing;
    return yield* adopt(deps, yield* deps.store.readRecord(id));
  },
  (effect, { loading }) => loading.withPermit(effect),
);

export const subjectOf = Effect.fn("Sessions.subjectOf")(function* (
  { sources, graph }: SessionsDeps,
  kind: SessionKind,
  name: string,
) {
  if (kind === "extraction" || kind === "probe") return (yield* sources.get(name)).id;
  if (kind === "card-extraction") {
    const view = yield* graph.read;
    const node = view.nodes.find((other) => linkKey(other.id) === linkKey(name));
    if (node === undefined) return yield* new NoteNotFound({ id: name });
    return node.id;
  }
  if (kind === "note-research" && isDraftId(name)) return name;
  return yield* new NoteNotFound({ id: name });
});

export const latestRecord = Effect.fn("Sessions.latestRecord")(function* (
  { store }: SessionsDeps,
  kind: SessionKind,
  subject: string,
) {
  const [latest] = (yield* store.readRecords)
    .filter((record) => record.kind === kind && linkKey(record.subject) === linkKey(subject))
    .sort((a, b) => b.created - a.created);
  return latest ?? null;
});

export const newSession = Effect.fn("Sessions.newSession")(function* (
  deps: SessionsDeps,
  kind: SessionKind,
  subject: string,
) {
  const created = yield* Clock.currentTimeMillis;
  const stamp = new Date(created).toISOString().replaceAll(/[:.]/gu, "-");
  const record: SessionRecord = {
    version: 2,
    id: `${stamp}-${NodeCrypto.randomBytes(3).toString("hex")}`,
    kind,
    subject,
    model: null,
    created,
    entries: [],
    items: [],
  };
  return yield* adopt(deps, record);
});

export const latestOrNew = (deps: SessionsDeps, kind: SessionKind, subject: string) =>
  Effect.flatMap(latestRecord(deps, kind, subject), (existing) =>
    existing === null ? newSession(deps, kind, subject) : adopt(deps, existing),
  );

export const passageOf = Effect.fn("Sessions.passageOf")(function* (
  { sources }: SessionsDeps,
  source: string,
  id: string,
) {
  const article = parseArticle(yield* sources.articleText(source));
  const passage = article.passages.find((other) => other.id === id);
  if (passage === undefined) return yield* new PassageRefused({ reason: "not-found" });
  return passage;
});

export const find = Effect.fn("Sessions.find")(function* (
  deps: SessionsDeps,
  { kind, subject }: { readonly kind: SessionKind; readonly subject: string },
) {
  const latest = yield* latestRecord(deps, kind, subject);
  if (latest === null) return null;
  return yield* SubscriptionRef.get((yield* adopt(deps, latest)).view);
});
