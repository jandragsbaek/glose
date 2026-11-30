import { SessionNotFound } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type * as ReadingLists from "../vault/ReadingLists.ts";
import type * as Settings from "../settings/Settings.ts";
import type { Live } from "./liveSession.ts";
import type { BeginTurn, PageDecisions } from "./pageDecisions.ts";
import { findMoreMessage, readingListKickoff } from "./readingListResearch.ts";
import type { SessionRecord, VaultError } from "./sessionRecord.ts";

interface ListDeps {
  readonly settings: Settings.Settings["Service"];
  readonly readingLists: ReadingLists.ReadingLists["Service"];
  readonly latestRecord: (
    kind: "reading-list",
    subject: string,
  ) => Effect.Effect<SessionRecord | null, VaultError>;
  readonly newSession: (kind: "reading-list", subject: string) => Effect.Effect<Live>;
  readonly adopt: (record: SessionRecord) => Effect.Effect<Live>;
  readonly beginTurn: BeginTurn;
  readonly pageDecisions: PageDecisions;
}

interface ListPage {
  readonly list: string;
  readonly page: string;
}

const listSession = Effect.fn("Sessions.listSession")(function* (
  { readingLists, latestRecord, adopt }: ListDeps,
  list: string,
) {
  const { id } = yield* readingLists.get(list);
  const latest = yield* latestRecord("reading-list", id);
  if (latest === null) return yield* new SessionNotFound({ id });
  return { id, session: yield* adopt(latest) };
});

const startReadingList = Effect.fn("Sessions.startReadingList")(function* (
  { settings, latestRecord, newSession, adopt, beginTurn }: ListDeps,
  list: { readonly id: string; readonly question: string; readonly known: string },
) {
  const { language } = (yield* settings.get).settings;
  const existing = yield* latestRecord("reading-list", list.id);
  const session =
    existing === null ? yield* newSession("reading-list", list.id) : yield* adopt(existing);
  yield* beginTurn(
    session,
    [{ _tag: "ReadingListStart", question: list.question, known: list.known }],
    [readingListKickoff(list, language ?? "en")],
  ).pipe(Effect.catchTags({ SessionBusy: () => Effect.void }));
  return yield* SubscriptionRef.get(session.view);
});

const keepReadingPage = Effect.fn("Sessions.keepReadingPage")(function* (
  deps: ListDeps,
  { list, page }: ListPage,
) {
  const { readingLists, pageDecisions } = deps;
  const { id, session } = yield* listSession(deps, list);
  yield* pageDecisions.keepForList(session, page, (reading) =>
    readingLists.addReading(id, reading),
  );
  return yield* readingLists.get(id);
});

const dropReadingPage = Effect.fn("Sessions.dropReadingPage")(function* (
  deps: ListDeps,
  { list, page }: ListPage,
) {
  const { session } = yield* listSession(deps, list);
  yield* deps.pageDecisions.dropForList(session, page);
});

const findMorePages = Effect.fn("Sessions.findMorePages")(function* (
  deps: ListDeps,
  { list, text }: { readonly list: string; readonly text: string },
) {
  const { session } = yield* listSession(deps, list);
  yield* deps.beginTurn(session, text === "" ? [] : [{ _tag: "UserMessage", text }], [
    findMoreMessage(text),
  ]);
});

export const make = (deps: ListDeps) => ({
  startReadingList: (list: Parameters<typeof startReadingList>[1]) => startReadingList(deps, list),
  keepReadingPage: (input: ListPage) => keepReadingPage(deps, input),
  dropReadingPage: (input: ListPage) => dropReadingPage(deps, input),
  findMorePages: (input: Parameters<typeof findMorePages>[1]) => findMorePages(deps, input),
});
