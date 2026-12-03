import { RPC_METHODS } from "@glose/contracts";
import * as Atom from "effect/reactivity/Atom";
import * as Reactivity from "effect/reactivity/Reactivity";

import { GloseClient } from "../rpc/client.ts";

export const WRITING_KEYS = { list: ["writing"] } as const;

export const writingListAtom = GloseClient.query(RPC_METHODS.writingList, undefined, {
  reactivityKeys: WRITING_KEYS.list,
});

export const writingProjectAtom = Atom.family((id: string) =>
  GloseClient.query(RPC_METHODS.writingGet, { id }),
);

export const createWritingAtom = GloseClient.mutation(RPC_METHODS.writingCreate);
export const saveWritingAtom = GloseClient.mutation(RPC_METHODS.writingSave);
export const reviewWritingAtom = GloseClient.mutation(RPC_METHODS.writingReview);
export const tryWordsAtom = GloseClient.mutation(RPC_METHODS.writingTryWords);
export const publishWritingAtom = GloseClient.mutation(RPC_METHODS.writingPublish);
export const setSiteFolderAtom = GloseClient.mutation(RPC_METHODS.settingsSetSiteFolder);
export const markPublishedAtom = GloseClient.mutation(RPC_METHODS.writingMarkPublished);
export const clearPublishedAtom = GloseClient.mutation(RPC_METHODS.writingClearPublished);

export const staleWritingAtom = GloseClient.runtime.fn<void>()(() =>
  Reactivity.invalidate(WRITING_KEYS.list),
);
