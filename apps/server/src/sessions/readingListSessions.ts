import { SessionNotFound } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type * as ReadingLists from "../vault/ReadingLists.ts";
import type * as Settings from "../settings/Settings.ts";
import type { Live } from "./liveSession.ts";
import type { BeginTurn, PageDecisions } from "./pageDecisions.ts";
import { findMoreMessage, readingListKickoff } from "./readingListResearch.ts";
import type { SessionRecord, VaultError } from "./sessionRecord.ts";

export const make = ({
  settings,
  readingLists,
  latestRecord,
  newSession,
  adopt,
  beginTurn,
  pageDecisions,
}: {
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
}) => {
  const listSession = Effect.fn("Sessions.listSession")(function* (list: string) {
    const { id } = yield* readingLists.get(list);
    const latest = yield* latestRecord("reading-list", id);
    if (latest === null) return yield* new SessionNotFound({ id });
    return { id, session: yield* adopt(latest) };
  });

  return {
    startReadingList: Effect.fn("Sessions.startReadingList")(function* (list: {
      readonly id: string;
      readonly question: string;
      readonly known: string;
    }) {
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
    }),

    keepReadingPage: Effect.fn("Sessions.keepReadingPage")(function* ({
      list,
      page,
    }: {
      readonly list: string;
      readonly page: string;
    }) {
      const { id, session } = yield* listSession(list);
      yield* pageDecisions.keepForList(session, page, (reading) =>
        readingLists.addReading(id, reading),
      );
      return yield* readingLists.get(id);
    }),

    dropReadingPage: Effect.fn("Sessions.dropReadingPage")(function* ({
      list,
      page,
    }: {
      readonly list: string;
      readonly page: string;
    }) {
      const { session } = yield* listSession(list);
      yield* pageDecisions.dropForList(session, page);
    }),

    findMorePages: Effect.fn("Sessions.findMorePages")(function* ({
      list,
      text,
    }: {
      readonly list: string;
      readonly text: string;
    }) {
      const { session } = yield* listSession(list);
      yield* beginTurn(session, text === "" ? [] : [{ _tag: "UserMessage", text }], [
        findMoreMessage(text),
      ]);
    }),
  };
};
