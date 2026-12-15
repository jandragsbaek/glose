import {
  type KnownVault,
  type VaultFolderAction,
  type VaultFolderUnavailable,
  type Language,
  Settings as SettingsData,
  type SettingsView,
  SiteFolderUnavailable,
  StorageError,
  type WebsiteOnGitHub,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as NodeCrypto from "node:crypto";

import * as ServerConfig from "../config.ts";
import * as VaultFolder from "../vault/VaultFolder.ts";
import { writeFileAtomic } from "../storage.ts";

export class Settings extends Context.Service<
  Settings,
  {
    readonly get: Effect.Effect<SettingsView, StorageError>;
    readonly computerId: Effect.Effect<string, StorageError>;
    readonly setLanguage: (language: Language) => Effect.Effect<SettingsView, StorageError>;
    readonly completeSetup: (input: {
      readonly language: Language;
      readonly vaultFolder: string;
      readonly action: Exclude<VaultFolderAction, "clone">;
      readonly leaving?: Effect.Effect<void>;
      readonly replaces?: string;
    }) => Effect.Effect<SettingsView, VaultFolderUnavailable | StorageError>;
    readonly forgetVault: (folder: string) => Effect.Effect<void, StorageError>;
    readonly setSiteFolder: (
      siteFolder: string,
    ) => Effect.Effect<SettingsView, SiteFolderUnavailable | StorageError>;
    readonly setSiteGitHub: (site: WebsiteOnGitHub) => Effect.Effect<SettingsView, StorageError>;
    readonly setDebugMode: (on: boolean) => Effect.Effect<SettingsView, StorageError>;
  }
>()("glose/Settings") {}

const SettingsJson = Schema.fromJsonString(SettingsData);
const decodeSettings = Schema.decodeUnknownEffect(SettingsData);
const encodeSettings = Schema.encodeEffect(SettingsJson);

const renameGraphFolder = ({ graphFolder, ...rest }: { readonly graphFolder: unknown }) => ({
  ...rest,
  vaultFolder: graphFolder,
});

const fromGraphFolderKey = (json: unknown): unknown =>
  typeof json === "object" && json !== null && "graphFolder" in json && !("vaultFolder" in json)
    ? renameGraphFolder(json)
    : json;

const EMPTY: SettingsData = { language: null, vaultFolder: null };

const ComputerJson = Schema.fromJsonString(Schema.Struct({ id: Schema.String }));
const decodeComputer = Schema.decodeUnknownEffect(ComputerJson);
const encodeComputer = Schema.encodeEffect(ComputerJson);

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const readSettings = Effect.fn("Settings.read")(function* (
  fs: FileSystem.FileSystem,
  file: string,
) {
  if (!(yield* fs.exists(file))) return EMPTY;
  const text = yield* fs.readFileString(file);
  const json = yield* Effect.try({
    try: (): unknown => JSON.parse(text),
    catch: (cause) => cause,
  });
  return yield* decodeSettings(fromGraphFolderKey(json));
}, Effect.mapError(storageError));

const readComputerId = Effect.fn("Settings.computerId")(function* (
  fs: FileSystem.FileSystem,
  dataDir: string,
  computerFile: string,
) {
  if (yield* fs.exists(computerFile)) {
    return (yield* decodeComputer(yield* fs.readFileString(computerFile))).id;
  }
  const id = NodeCrypto.randomBytes(4).toString("hex");
  yield* fs.makeDirectory(dataDir, { recursive: true });
  yield* writeFileAtomic(fs, computerFile, yield* encodeComputer({ id }));
  return id;
}, Effect.mapError(storageError));

const isFolder = (fs: FileSystem.FileSystem, target: string) =>
  fs.stat(target).pipe(
    Effect.map((info) => info.type === "Directory"),
    Effect.orElseSucceed(() => false),
  );

const isFree = Effect.fn("Settings.isFree")(
  function* (fs: FileSystem.FileSystem, target: string) {
    if (!(yield* fs.exists(target))) return true;
    if (!(yield* isFolder(fs, target))) return false;
    return (yield* fs.readDirectory(target)).length === 0;
  },
  Effect.orElseSucceed(() => false),
);

const SUGGESTION_TRIES = 20;

const withSite =
  (site: Pick<SettingsData, "siteFolder" | "siteGitHub">) =>
  (settings: SettingsData): SettingsData => ({ ...settings, ...site });

const freeVaultFolder = Effect.fn("Settings.freeVaultFolder")(function* (
  fs: FileSystem.FileSystem,
  first: string,
  known: ReadonlySet<string | null>,
) {
  for (let n = 1; n <= SUGGESTION_TRIES; n += 1) {
    const folder = n === 1 ? first : `${first} ${n}`;
    if (!known.has(folder) && (yield* isFree(fs, folder))) return folder;
  }
  return first;
});

const viewOf = Effect.fn("Settings.view")(function* (
  fs: FileSystem.FileSystem,
  settings: SettingsData,
  firstSuggestion: string,
) {
  const vaultMissing =
    settings.vaultFolder !== null && !(yield* isFolder(fs, settings.vaultFolder));
  const shown: SettingsView = {
    settings,
    suggestedVaultFolder: yield* freeVaultFolder(
      fs,
      firstSuggestion,
      new Set([settings.vaultFolder, ...(settings.vaults ?? []).map((vault) => vault.folder)]),
    ),
    vaultMissing,
  };
  return shown;
});

const withoutVault = (settings: SettingsData, folder: string): SettingsData =>
  settings.vaultFolder === folder
    ? settings
    : { ...settings, vaults: (settings.vaults ?? []).filter((vault) => vault.folder !== folder) };

interface OpenedVault {
  readonly language: Language;
  readonly folder: string;
  readonly openedAt: number;
  readonly replaces: string | undefined;
}

const withOpened = (
  settings: SettingsData,
  { folder, openedAt, replaces }: OpenedVault,
): ReadonlyArray<KnownVault> => {
  const vaults = settings.vaults ?? [];
  const left = settings.vaultFolder;
  const known =
    left === null || vaults.some((vault) => vault.folder === left)
      ? vaults
      : [{ folder: left, openedAt }, ...vaults];
  const others = known.filter((vault) => vault.folder !== folder && vault.folder !== replaces);
  return [{ folder, openedAt }, ...others];
};

const withVaultOpened = (settings: SettingsData, opened: OpenedVault): SettingsData => ({
  ...settings,
  language: opened.language,
  vaultFolder: opened.folder,
  vaults: withOpened(settings, opened),
});

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { dataDir, homeDir } = yield* ServerConfig.ServerConfig;
  const file = path.join(dataDir, "settings.json");
  const firstSuggestion = path.join(homeDir, "Glose");

  const read = readSettings(fs, file);

  const write = Effect.fn("Settings.write")(function* (settings: SettingsData) {
    yield* fs.makeDirectory(dataDir, { recursive: true });
    yield* writeFileAtomic(fs, file, yield* encodeSettings(settings));
  }, Effect.mapError(storageError));

  const view = (settings: SettingsData) => viewOf(fs, settings, firstSuggestion);

  const lock = yield* Semaphore.make(1);
  const update = (change: (settings: SettingsData) => SettingsData) =>
    lock.withPermit(
      Effect.gen(function* () {
        const next = change(yield* read);
        yield* write(next);
        return yield* view(next);
      }),
    );

  const computerId = readComputerId(fs, dataDir, path.join(dataDir, "computer.json"));

  const vaultFolders = VaultFolder.make(fs, path);

  return Settings.of({
    get: read.pipe(Effect.flatMap(view)),
    computerId,
    setLanguage: Effect.fn("Settings.setLanguage")(function* (language) {
      return yield* update((settings) => ({ ...settings, language }));
    }),
    completeSetup: Effect.fn("Settings.completeSetup")(function* ({
      language,
      vaultFolder,
      action,
      leaving,
      replaces,
    }) {
      const folder = vaultFolder.trim();
      yield* vaultFolders[action](folder);
      if (leaving !== undefined) yield* leaving;
      const openedAt = yield* Clock.currentTimeMillis;
      const opened = { language, folder: path.resolve(folder), openedAt, replaces };
      return yield* update((settings) => withVaultOpened(settings, opened));
    }),
    forgetVault: Effect.fn("Settings.forgetVault")(function* (folder) {
      yield* update((settings) => withoutVault(settings, folder));
    }),
    setSiteFolder: Effect.fn("Settings.setSiteFolder")(function* (siteFolder) {
      const folder = siteFolder.trim();
      const unavailable = (reason: SiteFolderUnavailable["reason"]) =>
        new SiteFolderUnavailable({ path: folder, reason });
      if (!path.isAbsolute(folder)) return yield* unavailable("not-absolute");
      if (!(yield* isFolder(fs, folder))) return yield* unavailable("not-found");
      if (!(yield* isFolder(fs, path.join(folder, "src")))) {
        return yield* unavailable("not-bridgetown");
      }
      return yield* update(withSite({ siteFolder: path.resolve(folder), siteGitHub: null }));
    }),
    setSiteGitHub: (site) => update(withSite({ siteFolder: null, siteGitHub: site })),
    setDebugMode: Effect.fn("Settings.setDebugMode")(function* (on) {
      return yield* update((settings) => ({ ...settings, debugMode: on }));
    }),
  });
});

export const layer = Layer.effect(Settings, make);
