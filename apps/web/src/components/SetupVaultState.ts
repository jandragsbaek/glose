import { useAtomSet } from "@effect/atom-react";
import {
  type CompleteSetup,
  type Language,
  VaultAlreadyHere,
  VaultBusy,
  type VaultFolderAction,
  VaultFolderUnavailable,
  type VaultRemoteUnavailableReason,
} from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { type SubmitEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { folderIn, lastName, parentOf } from "../domain/folderPlace.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { openVaultAtom } from "../state/vault.ts";
import { type ChosenRemote, remoteFailureOf, type RemoteSheetMode } from "./RemoteVaultSheet.tsx";
import type { Vault } from "./SetupVault.tsx";

export type FolderError = keyof Messages["setup"]["folderErrors"] | "needed" | "storage";
export type RemoteError = VaultRemoteUnavailableReason | "missing";

export type OpenBlocked =
  | { readonly _tag: "Busy" }
  | { readonly _tag: "AlreadyHere"; readonly folder: string };

const isBusy = Schema.is(VaultBusy);
const isAlreadyHere = Schema.is(VaultAlreadyHere);
const isFolderUnavailable = Schema.is(VaultFolderUnavailable);

const errorOf = (exit: Exit.Exit<unknown, unknown>): unknown =>
  Exit.isSuccess(exit) ? undefined : Option.getOrUndefined(Cause.findErrorOption(exit.cause));

export const blockedOf = (exit: Exit.Exit<unknown, unknown>): OpenBlocked | null => {
  const error = errorOf(exit);
  if (isBusy(error)) return { _tag: "Busy" };
  if (isAlreadyHere(error)) return { _tag: "AlreadyHere", folder: error.folder };
  return null;
};

export function useFolderChoice(suggested: string, initialAction: VaultFolderAction = "create") {
  const [action, setAction] = useState<VaultFolderAction>(initialAction);
  const [places, setPlaces] = useState<Record<VaultFolderAction, string>>({
    create: suggested,
    open: "",
    clone: suggested,
  });
  const folder = places[action];
  const setFolder = (next: string) => setPlaces((all) => ({ ...all, [action]: next }));
  const [error, setError] = useState<FolderError | null>(null);
  const choose = (option: VaultFolderAction) => {
    if (option === "open" && error === "not-empty") {
      setPlaces((all) => ({ ...all, open: folder }));
    }
    setAction(option);
    setError(null);
  };
  return { action, folder, setFolder, error, setError, choose };
}

export type FolderChoice = ReturnType<typeof useFolderChoice>;

export function useRemoteChoice() {
  const [remote, setRemote] = useState<ChosenRemote | null>(null);
  const [remoteError, setRemoteError] = useState<RemoteError | null>(null);
  const [sheet, setSheet] = useState<RemoteSheetMode | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const openSheet = (mode: RemoteSheetMode, from: HTMLButtonElement) => {
    opener.current = from;
    setSheet(mode);
  };
  const closeSheet = () => {
    flushSync(() => setSheet(null));
    opener.current?.focus();
  };
  const choose = (chosen: ChosenRemote) => {
    setRemote(chosen);
    setRemoteError(null);
    closeSheet();
  };
  return { remote, remoteError, setRemoteError, sheet, setSheet, openSheet, closeSheet, choose };
}

export type RemoteChoice = ReturnType<typeof useRemoteChoice>;

const startInOf = (action: VaultFolderAction, folder: string, home: string) => {
  if (action === "open") return folder === "" ? home : folder;
  const parent = parentOf(folder);
  return parent === "" ? home : parent;
};

export function usePickFolder(choice: FolderChoice, suggested: string) {
  const t = useT();
  const [typing, setTyping] = useState(false);
  const [picking, setPicking] = useState(false);
  const folders = window.gloseDesktop?.folders;
  const { action, folder } = choice;
  const pick = async () => {
    if (folders === undefined) return;
    setPicking(true);
    const chosen = await folders
      .choose({
        startIn: startInOf(action, folder, parentOf(suggested)),
        title: t.setup.pickTitle[action],
        button: t.setup.pickButton[action],
      })
      .catch(() => {
        setTyping(true);
        return null;
      });
    setPicking(false);
    if (chosen === null) return;
    const named = lastName(chosen).toLowerCase() === lastName(suggested).toLowerCase();
    choice.setFolder(action === "open" || named ? chosen : folderIn(chosen, lastName(suggested)));
    choice.setError(null);
  };
  return { typing, setTyping, picking, pick };
}

export type FolderPick = ReturnType<typeof usePickFolder>;

interface Settlers {
  readonly setBusy: (busy: boolean) => void;
  readonly setBlocked: (blocked: OpenBlocked) => void;
  readonly setRemoteError: (error: RemoteError) => void;
  readonly setError: (error: FolderError) => void;
  readonly focusFolder: () => void;
  readonly onVault: (vault: Vault) => void;
}

const settle = (exit: Exit.Exit<Vault, unknown>, to: Settlers) => {
  if (Exit.isSuccess(exit)) {
    to.setBusy(false);
    to.onVault(exit.value);
    return;
  }
  const held = blockedOf(exit);
  const remoteFailure = remoteFailureOf(exit);
  if (held !== null || remoteFailure !== null) {
    to.setBusy(false);
    if (held !== null) to.setBlocked(held);
    if (remoteFailure !== null) to.setRemoteError(remoteFailure);
    return;
  }
  const error = errorOf(exit);
  const reason: FolderError = isFolderUnavailable(error) ? error.reason : "storage";
  flushSync(() => {
    to.setBusy(false);
    to.setError(reason);
  });
  to.focusFolder();
};

const incomplete = (choice: FolderChoice, remoteChoice: RemoteChoice, focusFolder: () => void) => {
  if (choice.action === "clone" && remoteChoice.remote === null) {
    remoteChoice.setRemoteError("missing");
    return true;
  }
  if (choice.folder.trim() !== "") return false;
  flushSync(() => choice.setError("needed"));
  focusFolder();
  return true;
};

export function useOpenVault({
  language,
  choice,
  remoteChoice,
  onBusy,
  onVault,
  focusFolder,
  replaces,
}: {
  readonly replaces?: string | undefined;
  readonly language: Language;
  readonly choice: FolderChoice;
  readonly remoteChoice: RemoteChoice;
  readonly onBusy: (busy: boolean) => void;
  readonly onVault: (vault: Vault) => void;
  readonly focusFolder: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<OpenBlocked | null>(null);
  const openVault = useAtomSet(openVaultAtom, { mode: "promiseExit" });
  const { action, folder, setError } = choice;
  const { remote, setRemoteError } = remoteChoice;
  const cloning = action === "clone";
  const settlers = { setBusy, setBlocked, setRemoteError, setError, focusFolder, onVault };
  const last = useRef<CompleteSetup | null>(null);
  const formKey = [action, folder, remote?.url ?? ""].join("\n");
  const [blockedFor, setBlockedFor] = useState<string | null>(null);
  const open = async (payload: CompleteSetup, from: string | null) => {
    last.current = payload;
    setBlockedFor(from);
    setBlocked(null);
    setBusy(true);
    onBusy(true);
    const exit = await openVault(payload);
    onBusy(false);
    settle(exit, settlers);
  };
  const run = async () => {
    if (incomplete(choice, remoteChoice, focusFolder)) return;
    await open(
      {
        language,
        vaultFolder: folder,
        action,
        ...(cloning && remote !== null ? { remote: remote.url } : {}),
        ...(replaces === undefined ? {} : { replaces }),
      },
      formKey,
    );
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    await run();
  };
  return {
    busy,
    submit,
    blocked: blockedFor === null || blockedFor === formKey ? blocked : null,
    stopAndSwitch: async () => {
      if (last.current !== null) await open({ ...last.current, stopTurns: true }, blockedFor);
    },
    wait: () => setBlocked(null),
    openHere: (here: string) => open({ language, vaultFolder: here, action: "open" }, null),
  };
}
