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

export const CREATION_KEYS = ["website-creation"] as const;

export const websiteCreationAtom = GloseClient.query(RPC_METHODS.websiteCreation, undefined, {
  reactivityKeys: CREATION_KEYS,
});

export const creationLeftRunningAtom = Atom.make(false).pipe(Atom.keepAlive);

export const createWebsiteAtom = GloseClient.mutation(RPC_METHODS.websiteCreate);

export const ADDRESS_KEYS = ["website-address"] as const;

export const websiteAddressAtom = Atom.family((repository: string) =>
  GloseClient.query(
    RPC_METHODS.websiteAddress,
    { repository },
    { reactivityKeys: [...ADDRESS_KEYS, repository] },
  ),
);

export const setAddressAtom = GloseClient.mutation(RPC_METHODS.websiteSetAddress);

export const removeAddressAtom = GloseClient.mutation(RPC_METHODS.websiteRemoveAddress);
