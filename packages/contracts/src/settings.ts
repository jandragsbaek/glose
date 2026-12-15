import * as Schema from "effect/Schema";

import { RecallSettingsFile } from "./recall.ts";
import { WebsiteOnGitHub } from "./website.ts";

export const Language = Schema.Literals(["en", "da"]);
export type Language = typeof Language.Type;

export const KnownVault = Schema.Struct({
  folder: Schema.String,
  openedAt: Schema.Number,
});
export type KnownVault = typeof KnownVault.Type;

export const Settings = Schema.Struct({
  language: Schema.NullOr(Language),
  vaultFolder: Schema.NullOr(Schema.String),
  siteFolder: Schema.optionalKey(Schema.NullOr(Schema.String)),
  siteGitHub: Schema.optionalKey(Schema.NullOr(WebsiteOnGitHub)),
  vaults: Schema.optionalKey(Schema.Array(KnownVault)),
  debugMode: Schema.optionalKey(Schema.Boolean),
});
export type Settings = typeof Settings.Type;

export const DEBUG_MODE_DEFAULT = true;

export const debugModeOn = (settings: Settings): boolean =>
  settings.debugMode ?? DEBUG_MODE_DEFAULT;

export const SetDebugMode = Schema.Struct({ on: Schema.Boolean });
export type SetDebugMode = typeof SetDebugMode.Type;

export const SettingsView = Schema.Struct({
  settings: Settings,
  suggestedVaultFolder: Schema.String,
  vaultMissing: Schema.Boolean,
});
export type SettingsView = typeof SettingsView.Type;

export const VaultSettings = Schema.Struct({
  recall: Schema.optionalKey(RecallSettingsFile),
});
export type VaultSettings = typeof VaultSettings.Type;

export const VaultFolderAction = Schema.Literals(["create", "open", "clone"]);
export type VaultFolderAction = typeof VaultFolderAction.Type;

export const CompleteSetup = Schema.Struct({
  language: Language,
  vaultFolder: Schema.String,
  action: VaultFolderAction,
  remote: Schema.optionalKey(Schema.String),
  stopTurns: Schema.optionalKey(Schema.Boolean),
  replaces: Schema.optionalKey(Schema.String),
});
export type CompleteSetup = typeof CompleteSetup.Type;

export const CheckRemote = Schema.Struct({
  url: Schema.Trim.pipe(Schema.check(Schema.isNonEmpty())),
});
export type CheckRemote = typeof CheckRemote.Type;

export const VaultRemoteUnavailableReason = Schema.Literals(["no-git", "unreachable"]);
export type VaultRemoteUnavailableReason = typeof VaultRemoteUnavailableReason.Type;

export class VaultRemoteUnavailable extends Schema.TaggedError<VaultRemoteUnavailable>()(
  "VaultRemoteUnavailable",
  { reason: VaultRemoteUnavailableReason },
) {}

export class VaultFolderUnavailable extends Schema.TaggedError<VaultFolderUnavailable>()(
  "VaultFolderUnavailable",
  {
    path: Schema.String,
    reason: Schema.Literals([
      "not-absolute",
      "not-a-folder",
      "not-found",
      "not-empty",
      "not-writable",
    ]),
  },
) {}

export const VaultEntry = Schema.Struct({
  folder: Schema.String,
  openedAt: Schema.NullOr(Schema.Number),
  found: Schema.Boolean,
  remoteUrl: Schema.NullOr(Schema.String),
});
export type VaultEntry = typeof VaultEntry.Type;

export const VaultsView = Schema.Struct({
  open: Schema.NullOr(Schema.String),
  home: Schema.String,
  vaults: Schema.Array(VaultEntry),
});
export type VaultsView = typeof VaultsView.Type;

export const ForgetVault = Schema.Struct({ folder: Schema.String });
export type ForgetVault = typeof ForgetVault.Type;

export class VaultBusy extends Schema.TaggedError<VaultBusy>()("VaultBusy", {}) {}

export class VaultAlreadyHere extends Schema.TaggedError<VaultAlreadyHere>()("VaultAlreadyHere", {
  folder: Schema.String,
}) {}

export class VaultFolderNotSet extends Schema.TaggedError<VaultFolderNotSet>()(
  "VaultFolderNotSet",
  {},
) {}

export class StorageError extends Schema.TaggedError<StorageError>()("StorageError", {
  detail: Schema.String,
}) {}
