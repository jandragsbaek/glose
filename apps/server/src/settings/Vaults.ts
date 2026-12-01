import {
  type CompleteSetup,
  type SettingsView,
  type StorageError,
  VaultAlreadyHere,
  VaultBusy,
  type VaultEntry,
  type VaultFolderUnavailable,
  type VaultRemoteUnavailable,
  type VaultsView,
} from "@glose/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import type * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as ServerConfig from "../config.ts";
import { Sessions } from "../sessions/Sessions.ts";
import { Git } from "../versions/Git.ts";
import { withoutPassword } from "../versions/repository.ts";
import { Versions } from "../versions/Versions.ts";
import { Settings } from "./Settings.ts";
import { Setup } from "./Setup.ts";

export class Vaults extends Context.Service<
  Vaults,
  {
    readonly list: Effect.Effect<VaultsView, StorageError>;
    readonly forget: (folder: string) => Effect.Effect<void, StorageError>;
    readonly watchOpenFolder: Stream.Stream<string | null>;
    readonly open: (
      input: CompleteSetup,
    ) => Effect.Effect<
      SettingsView,
      VaultFolderUnavailable | VaultRemoteUnavailable | VaultBusy | VaultAlreadyHere | StorageError
    >;
  }
>()("glose/settings/Vaults") {}

const remoteKey = (url: string) =>
  withoutPassword(url)
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?/u, "")
    .replace(/^[^@/]+@([^:/]+):/u, "$1/")
    .replace(/\/+$/u, "")
    .replace(/\.git$/u, "");

const makeList = Effect.gen(function* () {
  const settings = yield* Settings;
  const git = yield* Git;
  const fs = yield* FileSystem.FileSystem;
  const { homeDir } = yield* ServerConfig.ServerConfig;

  const found = (folder: string) =>
    fs.stat(folder).pipe(
      Effect.map((info) => info.type === "Directory"),
      Effect.orElseSucceed(() => false),
    );

  const output = (folder: string, args: ReadonlyArray<string>) =>
    git.run(folder, args).pipe(Effect.map((text) => text.trim()));

  const remoteUrlOf = Effect.fn("Vaults.remoteUrlOf")(
    function* (folder: string) {
      if ((yield* output(folder, ["rev-parse", "--show-cdup"])) !== "") return null;
      const names = (yield* output(folder, ["remote"])).split("\n").filter((n) => n !== "");
      const name = names.includes("origin") ? "origin" : names[0];
      if (name === undefined) return null;
      return withoutPassword(yield* output(folder, ["config", "--get", `remote.${name}.url`]));
    },
    Effect.orElseSucceed(() => null),
  );

  const entryOf = Effect.fn("Vaults.entryOf")(function* (folder: string, openedAt: number | null) {
    const here = yield* found(folder);
    const entry: VaultEntry = {
      folder,
      openedAt,
      found: here,
      remoteUrl: here ? yield* remoteUrlOf(folder) : null,
    };
    return entry;
  });

  return Effect.gen(function* () {
    const { vaultFolder, vaults = [] } = (yield* settings.get).settings;
    const known =
      vaultFolder === null || vaults.some((vault) => vault.folder === vaultFolder)
        ? vaults
        : [{ folder: vaultFolder, openedAt: null }, ...vaults];
    const entries = yield* Effect.forEach(known, (vault) => entryOf(vault.folder, vault.openedAt), {
      concurrency: 4,
    });
    const view: VaultsView = { open: vaultFolder, home: homeDir, vaults: entries };
    return view;
  });
});

export const make = Effect.gen(function* () {
  const settings = yield* Settings;
  const setup = yield* Setup;
  const versions = yield* Versions;
  const sessions = yield* Sessions;
  const path = yield* Path.Path;
  const switching = yield* Semaphore.make(1);
  const list = yield* makeList;

  const opened = yield* SubscriptionRef.make<string | null>(
    yield* settings.get.pipe(
      Effect.map((view) => view.settings.vaultFolder),
      Effect.orElseSucceed(() => null),
    ),
  );

  const refuseSecondCopy = Effect.fn("Vaults.refuseSecondCopy")(function* (remote: string) {
    const wanted = remoteKey(remote);
    const { vaults } = yield* list;
    const match = vaults.find(
      (vault) => vault.remoteUrl !== null && remoteKey(vault.remoteUrl) === wanted,
    );
    if (match !== undefined) yield* new VaultAlreadyHere({ folder: match.folder });
  });

  const open = Effect.fn("Vaults.open")(
    function* (input: CompleteSetup) {
      const current = (yield* settings.get).settings.vaultFolder;
      const target = path.resolve(input.vaultFolder.trim());
      const away = current !== null && current !== target;
      if (away && input.stopTurns !== true && (yield* sessions.running)) {
        return yield* new VaultBusy();
      }
      if (input.action === "clone" && input.remote !== undefined) {
        yield* refuseSecondCopy(input.remote);
      }
      const leaving = Effect.andThen(sessions.closeAll, versions.switchTo(target));
      const view = yield* setup.complete(input, away ? leaving : undefined);
      if (away) yield* versions.tick;
      yield* SubscriptionRef.set(opened, view.settings.vaultFolder);
      return view;
    },
    Effect.uninterruptible,
    switching.withPermits(1),
  );

  return Vaults.of({
    list,
    forget: (folder) => settings.forgetVault(folder),
    watchOpenFolder: SubscriptionRef.changes(opened),
    open,
  });
});

export const layer = Layer.effect(Vaults, make);
