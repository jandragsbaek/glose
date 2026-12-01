import { type ForgetVault, RPC_METHODS, type VaultFolderAction } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as Atom from "effect/reactivity/Atom";
import * as Reactivity from "effect/reactivity/Reactivity";
import * as Stream from "effect/Stream";

import { GloseClient } from "../rpc/client.ts";

export const VAULT_KEYS = { vaults: ["vaults"] } as const;

export const vaultsAtom = GloseClient.query(RPC_METHODS.vaultsList, undefined, {
  reactivityKeys: VAULT_KEYS.vaults,
});

export const forgetVaultAtom = GloseClient.runtime.fn<ForgetVault>()(
  Effect.fnUntraced(function* (payload) {
    const client = yield* GloseClient;
    return yield* Reactivity.mutation(client(RPC_METHODS.vaultsForget, payload), VAULT_KEYS.vaults);
  }),
);

export const staleVaultsAtom = GloseClient.runtime.fn<void>()(() =>
  Reactivity.invalidate(VAULT_KEYS.vaults),
);

export const openVaultFolderAtom = GloseClient.runtime
  .atom(
    Stream.unwrap(
      GloseClient.use((client) => Effect.succeed(client(RPC_METHODS.vaultsWatch, undefined))),
    ),
  )
  .pipe(Atom.keepAlive);

export interface AddVault {
  readonly action: VaultFolderAction;
  readonly replaces: string | null;
}

export const addVaultAtom = Atom.make<AddVault | null>(null).pipe(Atom.keepAlive);

export interface OpeningVault {
  readonly folder: string;
  readonly problem: "busy" | "failed" | null;
}

export const openingVaultAtom = Atom.make<OpeningVault | null>(null).pipe(Atom.keepAlive);

export const reopenOnToday = () => window.location.assign("/");
