import { RPC_METHODS } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as Atom from "effect/reactivity/Atom";
import * as Stream from "effect/Stream";

import { GloseClient } from "../rpc/client.ts";

export const websiteStatusAtom = GloseClient.runtime
  .atom(
    Stream.unwrap(
      GloseClient.use((client) => Effect.succeed(client(RPC_METHODS.websiteWatch, undefined))),
    ),
  )
  .pipe(Atom.keepAlive);

export const websiteSitesAtom = Atom.family((login: string) =>
  GloseClient.query(RPC_METHODS.websiteSites, undefined, {
    reactivityKeys: ["website-sites", login],
  }),
);

export const chooseWebsiteAtom = GloseClient.mutation(RPC_METHODS.websiteChoose);

export const websiteSheetAtom = Atom.make(false).pipe(Atom.keepAlive);
