import { useAtomSet } from "@effect/atom-react";
import type { Language, VaultFolderAction, VaultRemoteUnavailableReason } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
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

export function useFolderChoice(suggested: string) {
  const [action, setAction] = useState<VaultFolderAction>("create");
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

export function useOpenVault({
  language,
  choice,
  remoteChoice,
  onBusy,
  onVault,
  focusFolder,
}: {
  readonly language: Language;
  readonly choice: FolderChoice;
  readonly remoteChoice: RemoteChoice;
  readonly onBusy: (busy: boolean) => void;
  readonly onVault: (vault: Vault) => void;
  readonly focusFolder: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const openVault = useAtomSet(openVaultAtom, { mode: "promiseExit" });
  const { action, folder, setError } = choice;
  const { remote, setRemoteError } = remoteChoice;
  const cloning = action === "clone";
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (cloning && remote === null) {
      setRemoteError("missing");
      return;
    }
    if (folder.trim() === "") {
      flushSync(() => setError("needed"));
      focusFolder();
      return;
    }
    setBusy(true);
    onBusy(true);
    const exit = await openVault({
      language,
      vaultFolder: folder,
      action,
      ...(cloning && remote !== null ? { remote: remote.url } : {}),
    });
    onBusy(false);
    if (Exit.isSuccess(exit)) {
      setBusy(false);
      onVault(exit.value);
      return;
    }
    const remoteFailure = remoteFailureOf(exit);
    if (remoteFailure !== null) {
      setBusy(false);
      setRemoteError(remoteFailure);
      return;
    }
    const failure = Cause.findErrorOption(exit.cause);
    flushSync(() => {
      setBusy(false);
      setError(
        Option.isSome(failure) && failure.value._tag === "VaultFolderUnavailable"
          ? failure.value.reason
          : "storage",
      );
    });
    focusFolder();
  };
  return { busy, submit };
}
