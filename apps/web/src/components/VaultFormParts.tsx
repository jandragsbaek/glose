import type { VaultFolderAction } from "@glose/contracts";
import { CircleAlert } from "lucide-react";

import { folderIn, lastName, parentOf } from "../domain/folderPlace.ts";
import { useT } from "../i18n/I18n.tsx";
import type { ChosenRemote } from "./RemoteVaultSheet.tsx";
import type { FolderChoice, RemoteChoice, useOpenVault } from "./SetupVaultState.ts";
import { Notice } from "./ui.tsx";
import { usePlaceWords } from "./VaultPlace.tsx";

type VaultOpening = ReturnType<typeof useOpenVault>;

const repositoryNameOf = (remote: ChosenRemote) =>
  lastName(remote.repository?.fullName ?? remote.url.replace(/\.git\/?$/u, "")).replace(
    /^.*:/u,
    "",
  );

export function chooseNamedAfterRemote({
  choice,
  remoteChoice,
  suggested,
  nameAfterRemote,
}: {
  readonly choice: FolderChoice;
  readonly remoteChoice: RemoteChoice;
  readonly suggested: string;
  readonly nameAfterRemote: boolean;
}) {
  return (chosen: ChosenRemote) => {
    remoteChoice.choose(chosen);
    const name = repositoryNameOf(chosen);
    if (nameAfterRemote && choice.folder === suggested && name !== "") {
      choice.setFolder(folderIn(parentOf(suggested), name));
    }
  };
}

export function OpenBlockedNotice({
  opening,
  home,
}: {
  readonly opening: VaultOpening;
  readonly home: string;
}) {
  const t = useT();
  const placeWords = usePlaceWords();
  const { blocked, busy } = opening;
  if (blocked === null) return null;
  const onStop = () => void opening.stopAndSwitch();
  const onWait = opening.wait;
  const onOpenHere = (folder: string) => void opening.openHere(folder);
  if (blocked._tag === "Busy") {
    return (
      <div className="panel__body">
        <Notice tone="error" title={t.vaults.busyTitle}>
          <p>{t.vaults.busy}</p>
          <div className="button-row">
            <button type="button" className="button" disabled={busy} onClick={onStop}>
              {t.vaults.stopAndSwitch}
            </button>
            <button type="button" className="button button--quiet" onClick={onWait}>
              {t.vaults.wait}
            </button>
          </div>
        </Notice>
      </div>
    );
  }
  return (
    <div className="panel__body">
      <p className="field__error" role="alert">
        <CircleAlert className="call__icon" aria-hidden="true" />
        {t.vaults.alreadyHere(placeWords(blocked.folder, home))}
      </p>
      <div className="button-row">
        <button
          type="button"
          className="button button--primary"
          disabled={busy}
          onClick={() => onOpenHere(blocked.folder)}
        >
          {t.vaults.openIt}
        </button>
      </div>
    </div>
  );
}

export function VaultFoot({
  action,
  busy,
  ready,
  onBack,
  backLabel,
}: {
  readonly action: VaultFolderAction;
  readonly busy: boolean;
  readonly ready: boolean;
  readonly onBack: () => void;
  readonly backLabel?: string;
}) {
  const t = useT();
  const cloning = action === "clone";
  return (
    <div className="panel__body setup__foot">
      <button type="button" className="button button--quiet" disabled={busy} onClick={onBack}>
        {backLabel ?? t.setup.back}
      </button>
      <div className="setup__foot-end">
        {busy && cloning ? (
          <span className="live" role="status">
            {t.setup.remote.copyingNote}
          </span>
        ) : null}
        <button
          type="submit"
          className={ready ? "button button--primary" : "button"}
          disabled={busy}
        >
          {busy && cloning ? t.setup.copying : t.setup.vaultSubmit[action]}
        </button>
      </div>
    </div>
  );
}
