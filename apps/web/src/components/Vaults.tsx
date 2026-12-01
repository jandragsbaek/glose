import { useAtom, useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import type { VaultEntry, VaultsView } from "@glose/contracts";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Check, FolderClosed, Plus, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { lastName } from "../domain/folderPlace.ts";
import { useLanguage, useT } from "../i18n/I18n.tsx";
import { openVaultAtom, settingsAtom } from "../state/vault.ts";
import {
  addVaultAtom,
  forgetVaultAtom,
  openingVaultAtom,
  openVaultFolderAtom,
  reopenOnToday,
  vaultsAtom,
} from "../state/vaults.ts";
import { remotePlace } from "./Backup.tsx";
import { VaultForm } from "./SetupVault.tsx";
import { blockedOf } from "./SetupVaultState.ts";
import { Notice } from "./ui.tsx";
import { usePlaceWithin } from "./VaultPlace.tsx";

type SwitchProblem =
  | { readonly _tag: "Busy"; readonly folder: string }
  | { readonly _tag: "Failed" };

function useSwitchVault() {
  const language = useLanguage();
  const open = useAtomSet(openVaultAtom, { mode: "promiseExit" });
  const setOpening = useAtomSet(openingVaultAtom);
  const refreshList = useAtomRefresh(vaultsAtom);
  const [problem, setProblem] = useState<SwitchProblem | null>(null);
  const switchTo = async (folder: string, stopTurns = false) => {
    setProblem(null);
    setOpening(folder);
    const exit = await open({
      language,
      vaultFolder: folder,
      action: "open",
      ...(stopTurns ? { stopTurns } : {}),
    });
    if (Exit.isSuccess(exit)) {
      reopenOnToday();
      return;
    }
    setOpening(null);
    if (blockedOf(exit)?._tag === "Busy") {
      setProblem({ _tag: "Busy", folder });
      return;
    }
    setProblem({ _tag: "Failed" });
    refreshList();
  };
  return { switchTo, problem, dismiss: () => setProblem(null) };
}

export function useFollowVaultSwitch() {
  const result = useAtomValue(openVaultFolderAtom);
  const seen = useRef<string | null | undefined>(undefined);
  const folder = AsyncResult.isSuccess(result) ? result.value : undefined;
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- follows the server's open Vault: a switch from another window reloads this one on Today
  useEffect(() => {
    if (folder === undefined) return;
    const before = seen.current;
    seen.current = folder;
    if (before !== undefined && before !== null && before !== folder) reopenOnToday();
  }, [folder]);
}

export function VaultChooser({
  compact,
  hint,
  onLeave,
}: {
  readonly compact: boolean;
  readonly hint: string;
  readonly onLeave?: () => void;
}) {
  const t = useT();
  const result = useAtomValue(vaultsAtom);
  const setAdd = useAtomSet(addVaultAtom);
  const view = AsyncResult.getOrElse(result, () => null);
  const { switchTo, problem, dismiss } = useSwitchVault();
  const add = (replaces: string | null) => {
    onLeave?.();
    setAdd({ action: replaces === null ? "create" : "open", replaces });
  };
  return (
    <div className="vault-chooser">
      {view === null ? (
        <p className="status">
          {AsyncResult.isFailure(result) ? t.vaults.failed : t.common.loading}
        </p>
      ) : (
        <>
          <SwitchNotice
            problem={problem}
            onStop={(folder) => void switchTo(folder, true)}
            onWait={dismiss}
          />
          <ul className="vault-list">
            {view.vaults.map((entry) => (
              <VaultRow
                key={entry.folder}
                entry={entry}
                view={view}
                compact={compact}
                onOpen={() => void switchTo(entry.folder)}
                onFind={() => add(entry.folder)}
              />
            ))}
          </ul>
        </>
      )}
      <div className="vault-chooser__foot">
        <button type="button" className="button button--primary" onClick={() => add(null)}>
          <Plus className="button__icon" aria-hidden="true" />
          {t.vaults.add}
        </button>
        <p className="field__hint">{hint}</p>
      </div>
    </div>
  );
}

function SwitchNotice({
  problem,
  onStop,
  onWait,
}: {
  readonly problem: SwitchProblem | null;
  readonly onStop: (folder: string) => void;
  readonly onWait: () => void;
}) {
  const t = useT();
  if (problem === null) return null;
  if (problem._tag === "Failed") {
    return <Notice tone="error" title={t.vaults.failed} />;
  }
  return (
    <Notice tone="error" title={t.vaults.busyTitle}>
      <p>{t.vaults.busy}</p>
      <div className="button-row">
        <button type="button" className="button" onClick={() => onStop(problem.folder)}>
          {t.vaults.stopAndSwitch}
        </button>
        <button type="button" className="button button--quiet" onClick={onWait}>
          {t.vaults.wait}
        </button>
      </div>
    </Notice>
  );
}

function VaultRow({
  entry,
  view,
  compact,
  onOpen,
  onFind,
}: {
  readonly entry: VaultEntry;
  readonly view: VaultsView;
  readonly compact: boolean;
  readonly onOpen: () => void;
  readonly onFind: () => void;
}) {
  const t = useT();
  const within = usePlaceWithin();
  const name = lastName(entry.folder);
  const isOpen = entry.folder === view.open;
  const place = within(entry.folder, view.home);
  const backup = entry.remoteUrl === null ? t.vaults.onlyHere : remotePlace(entry.remoteUrl).label;
  return (
    <li className={isOpen ? "vault-list__row vault-list__row--open" : "vault-list__row"}>
      <div className="vault-list__what">
        <span className="vault-list__name">
          <FolderClosed className="vault-list__icon" aria-hidden="true" />
          <strong>{name}</strong>
        </span>
        <span className="vault-list__meta">
          {entry.found ? (
            `${place} · ${backup}`
          ) : (
            <>
              <span className="vault-list__missing">
                <TriangleAlert className="vault-list__icon" aria-hidden="true" />
                {t.vaults.notFound}
              </span>{" "}
              · {place}
            </>
          )}
        </span>
        {compact ? null : (
          <span className="vault-list__path">
            {entry.folder}
            {entry.openedAt === null ? null : ` · ${t.vaults.opened(new Date(entry.openedAt))}`}
          </span>
        )}
      </div>
      <VaultRowActions
        entry={entry}
        name={name}
        isOpen={isOpen}
        compact={compact}
        onOpen={onOpen}
        onFind={onFind}
      />
    </li>
  );
}

function VaultRowActions({
  entry,
  name,
  isOpen,
  compact,
  onOpen,
  onFind,
}: {
  readonly entry: VaultEntry;
  readonly name: string;
  readonly isOpen: boolean;
  readonly compact: boolean;
  readonly onOpen: () => void;
  readonly onFind: () => void;
}) {
  const t = useT();
  const forget = useAtomSet(forgetVaultAtom);
  const canForget = !isOpen && (!compact || !entry.found);
  return (
    <div className="vault-list__actions">
      {isOpen && entry.found ? (
        <span className="vault-list__now">
          <Check className="vault-list__icon" aria-hidden="true" />
          {t.vaults.openNow}
        </span>
      ) : null}
      {!isOpen && entry.found ? (
        <button
          type="button"
          className="button"
          aria-label={t.vaults.openNamed(name)}
          onClick={onOpen}
        >
          {t.vaults.open}
        </button>
      ) : null}
      {entry.found ? null : (
        <button
          type="button"
          className="button"
          aria-label={t.vaults.findNamed(name)}
          onClick={onFind}
        >
          {t.vaults.findIt}
        </button>
      )}
      {canForget ? (
        <button
          type="button"
          className="button button--quiet"
          aria-label={t.vaults.forgetNamed(name)}
          onClick={() => forget({ folder: entry.folder })}
        >
          {t.vaults.forget}
        </button>
      ) : null}
    </div>
  );
}

export function AddVaultSheet() {
  const t = useT();
  const language = useLanguage();
  const [add, setAdd] = useAtom(addVaultAtom);
  const settings = AsyncResult.getOrElse(useAtomValue(settingsAtom), () => null);
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement | null>(null);
  const [busy, setBusy] = useState(false);
  if (add === null || settings === null) return null;
  const close = () => {
    dialog.current?.close();
    setAdd(null);
  };
  return (
    <dialog
      className="sheet"
      aria-labelledby={titleId}
      ref={(node) => {
        dialog.current = node;
        if (node !== null && !node.open) node.showModal();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="panel" data-initial="accent">
        <div className="panel__head">
          <h2 className="panel__title" id={titleId}>
            {add.replaces === null ? t.vaults.addTitle : t.vaults.findTitle(lastName(add.replaces))}
          </h2>
        </div>
        <VaultForm
          view={settings}
          language={language}
          initialAction={add.action}
          backLabel={t.vaults.cancel}
          nameAfterRemote
          onBusy={setBusy}
          onBack={close}
          replaces={add.replaces ?? undefined}
          onVault={reopenOnToday}
        />
      </div>
    </dialog>
  );
}

export function OpeningVeil() {
  const t = useT();
  const folder = useAtomValue(openingVaultAtom);
  if (folder === null) return null;
  return (
    <dialog
      className="vault-opening"
      ref={(node) => {
        if (node !== null && !node.open) node.showModal();
      }}
      onCancel={(event) => event.preventDefault()}
    >
      <p className="vault-opening__title live" role="status">
        {t.vaults.opening(lastName(folder))}
      </p>
      <p className="field__hint">{t.vaults.openingNote}</p>
    </dialog>
  );
}
