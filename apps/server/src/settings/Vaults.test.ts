import { VaultAlreadyHere } from "@glose/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { layerServices, makeDirs } from "../testkit/services.ts";
import * as Git from "../versions/Git.ts";
import { Versions } from "../versions/Versions.ts";
import { remoteKey, Vaults } from "./Vaults.ts";

const onComputer = (dirs: { readonly dataDir: string; readonly homeDir: string }) =>
  Effect.provide(layerServices(dirs));

it.layer(NodeServices.layer)("Vaults", (it) => {
  it.effect("saves the open Vault as a Version before it opens another, and lists both", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dirs = yield* makeDirs;
      const first = path.join(dirs.homeDir, "Glose");
      const second = path.join(dirs.homeDir, "Speciale");

      const { pending, listed } = yield* Effect.gen(function* () {
        const vaults = yield* Vaults;
        const versions = yield* Versions;
        const git = Git.make();
        yield* vaults.open({ language: "en", vaultFolder: first, action: "create" });
        yield* versions.tick;
        yield* fs.writeFileString(path.join(first, "Attention residue.md"), "Part of the mind.\n");

        yield* vaults.open({ language: "en", vaultFolder: second, action: "create" });

        return {
          pending: yield* git.run(first, ["status", "--porcelain"]),
          listed: yield* vaults.list,
        };
      }).pipe(onComputer(dirs));

      assert.strictEqual(pending, "");
      assert.strictEqual(listed.open, second);
      assert.deepStrictEqual(
        listed.vaults.map((vault) => [vault.folder, vault.found]),
        [
          [second, true],
          [first, true],
        ],
      );
    }).pipe(Effect.scoped),
  );

  it.effect("lists the Vault that was open before Glose kept a list of Vaults", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dirs = yield* makeDirs;
      const earlier = path.join(dirs.homeDir, "Glose");
      const added = path.join(dirs.homeDir, "Speciale");
      yield* fs.makeDirectory(earlier, { recursive: true });
      yield* fs.makeDirectory(dirs.dataDir, { recursive: true });
      yield* fs.writeFileString(
        path.join(dirs.dataDir, "settings.json"),
        JSON.stringify({ language: "en", vaultFolder: earlier }),
      );

      const listed = yield* Effect.gen(function* () {
        const vaults = yield* Vaults;
        yield* vaults.open({ language: "en", vaultFolder: added, action: "create" });
        return yield* vaults.list;
      }).pipe(onComputer(dirs));

      assert.deepStrictEqual(
        listed.vaults.map((vault) => vault.folder),
        [added, earlier],
      );
    }).pipe(Effect.scoped),
  );

  it.effect("keeps a missing Vault on the list until the user forgets it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dirs = yield* makeDirs;
      const gone = path.join(dirs.homeDir, "Old notes");
      const open = path.join(dirs.homeDir, "Glose");

      const { before, after } = yield* Effect.gen(function* () {
        const vaults = yield* Vaults;
        yield* vaults.open({ language: "en", vaultFolder: gone, action: "create" });
        yield* vaults.open({ language: "en", vaultFolder: open, action: "create" });
        yield* fs.remove(gone, { recursive: true });
        const before = yield* vaults.list;
        yield* vaults.forget(gone);
        yield* vaults.forget(open);
        return { before, after: yield* vaults.list };
      }).pipe(onComputer(dirs));

      assert.deepStrictEqual(
        before.vaults.map((vault) => [vault.folder, vault.found]),
        [
          [open, true],
          [gone, false],
        ],
      );
      assert.deepStrictEqual(
        after.vaults.map((vault) => vault.folder),
        [open],
      );
    }).pipe(Effect.scoped),
  );

  it.effect("opens nothing new for a repository that is already a Vault here", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const dirs = yield* makeDirs;
      const here = path.join(dirs.homeDir, "Glose");

      const refused = yield* Effect.gen(function* () {
        const vaults = yield* Vaults;
        const git = Git.make();
        yield* vaults.open({ language: "en", vaultFolder: here, action: "create" });
        yield* git.run(here, ["init", "--quiet", "--initial-branch=main"]);
        yield* git.run(here, ["remote", "add", "origin", "git@github.com:jan/glose-vault.git"]);
        return yield* vaults
          .open({
            language: "en",
            vaultFolder: path.join(dirs.homeDir, "glose-vault"),
            action: "clone",
            remote: "https://github.com/jan/glose-vault",
          })
          .pipe(Effect.flip);
      }).pipe(onComputer(dirs));

      assert.deepStrictEqual(refused, new VaultAlreadyHere({ folder: here }));
    }).pipe(Effect.scoped),
  );

  it("spells the addresses of one repository the same way", () => {
    assert.strictEqual(
      remoteKey("https://token@github.com/Jan/glose-vault.git/"),
      remoteKey("git@github.com:jan/glose-vault"),
    );
    assert.notStrictEqual(
      remoteKey("https://github.com/jan/glose-vault"),
      remoteKey("https://github.com/jan/other"),
    );
  });
});
