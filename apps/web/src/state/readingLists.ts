import { RPC_METHODS } from "@glose/contracts";
import * as Atom from "effect/reactivity/Atom";

import { GloseClient } from "../rpc/client.ts";
import { SESSION_KEYS } from "./sessions.ts";

export const READING_LIST_KEYS = { lists: ["reading-lists"] } as const;

export const readingListsAtom = GloseClient.query(RPC_METHODS.readingListsList, undefined, {
  reactivityKeys: READING_LIST_KEYS.lists,
});

export const readingListAtom = Atom.family((id: string) =>
  GloseClient.query(
    RPC_METHODS.readingListsGet,
    { id },
    { reactivityKeys: READING_LIST_KEYS.lists },
  ),
);

export const readingListSessionAtom = Atom.family((id: string) =>
  GloseClient.query(
    RPC_METHODS.sessionsFind,
    { kind: "reading-list", subject: id },
    { reactivityKeys: SESSION_KEYS.sessions },
  ),
);

export const createReadingListAtom = GloseClient.mutation(RPC_METHODS.readingListsCreate);
export const keepReadingPageAtom = GloseClient.mutation(RPC_METHODS.readingListsKeepPage);
export const dropReadingPageAtom = GloseClient.mutation(RPC_METHODS.readingListsDropPage);
export const findMorePagesAtom = GloseClient.mutation(RPC_METHODS.readingListsFindMore);
