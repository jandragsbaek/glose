import type { Language, SettingsView, VaultFolderAction } from "@glose/contracts";
import { CircleAlert, FolderClosed, FolderOpen } from "lucide-react";
import { type RefObject, useId, useRef } from "react";
import { flushSync } from "react-dom";

import { type FolderPlace, folderPlace, parentOf } from "../domain/folderPlace.ts";
import { useT } from "../i18n/I18n.tsx";
import { remotePlace } from "./Backup.tsx";
import { type ChosenRemote, RemoteVaultSheet, type RemoteSheetMode } from "./RemoteVaultSheet.tsx";
import {
  type FolderChoice,
  type FolderError,
  type FolderPick,
  type RemoteChoice,
  type RemoteError,
  useFolderChoice,
  useOpenVault,
  usePickFolder,
  useRemoteChoice,
} from "./SetupVaultState.ts";
import { MoreDetails } from "./textImport.tsx";
import { Notice, Panel } from "./ui.tsx";

export interface Vault {
  readonly folder: string;
  readonly sources: number;
}

const FOLDER_ACTIONS: ReadonlyArray<VaultFolderAction> = ["create", "open", "clone"];

export function VaultStep({
  view,
  language,
  vault,
  onVault,
  onBusy,
  onBack,
  onNext,
}: {
  readonly view: SettingsView;
  readonly language: Language;
  readonly vault: Vault | null;
  readonly onVault: (vault: Vault) => void;
  readonly onBusy: (busy: boolean) => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
}) {
  const t = useT();
  const next = useRef<HTMLButtonElement>(null);
  const opened = (chosen: Vault) => {
    flushSync(() => onVault(chosen));
    next.current?.focus();
  };
  return (
    <Panel title={t.setup.steps.vault} initial="accent">
      {vault === null ? (
        <VaultForm
          view={view}
          language={language}
          onVault={opened}
          onBusy={onBusy}
          onBack={onBack}
        />
      ) : (
        <VaultChosen
          vault={vault}
          home={parentOf(view.suggestedVaultFolder)}
          nextRef={next}
          onBack={onBack}
          onNext={onNext}
        />
      )}
    </Panel>
  );
}

function VaultForm({
  view,
  language,
  onVault,
  onBusy,
  onBack,
}: {
  readonly view: SettingsView;
  readonly language: Language;
  readonly onVault: (vault: Vault) => void;
  readonly onBusy: (busy: boolean) => void;
  readonly onBack: () => void;
}) {
  const folderId = useId();
  const hintId = useId();
  const errorId = useId();
  const remoteErrorId = useId();
  const ids = { folder: folderId, hint: hintId, error: errorId, remoteError: remoteErrorId };
  const suggested = view.suggestedVaultFolder;
  const choice = useFolderChoice(suggested);
  const remoteChoice = useRemoteChoice();
  const picker = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const pick = usePickFolder(choice, suggested);
  const folders = window.gloseDesktop?.folders;
  const focusFolder = () => (folders === undefined ? field.current : picker.current)?.focus();
  const { busy, submit } = useOpenVault({
    language,
    choice,
    remoteChoice,
    onBusy,
    onVault,
    focusFolder,
  });
  const { action, folder } = choice;
  const { remote, sheet } = remoteChoice;
  const ready = folder.trim() !== "" && (action !== "clone" || remote !== null);

  return (
    <>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <VaultFields
          choice={choice}
          remoteChoice={remoteChoice}
          home={parentOf(suggested)}
          ids={ids}
          busy={busy}
          pick={pick}
          picker={picker}
          field={field}
        />
        <VaultFoot action={action} busy={busy} ready={ready} onBack={onBack} />
      </form>
      {sheet === null ? null : (
        <RemoteVaultSheet
          mode={sheet}
          onMode={remoteChoice.setSheet}
          onClose={remoteChoice.closeSheet}
          onChoose={remoteChoice.choose}
        />
      )}
    </>
  );
}

type FieldIds = {
  readonly folder: string;
  readonly hint: string;
  readonly error: string;
  readonly remoteError: string;
};

type FieldsProps = {
  readonly choice: FolderChoice;
  readonly home: string;
  readonly ids: FieldIds;
  readonly busy: boolean;
  readonly pick: FolderPick;
  readonly picker: RefObject<HTMLButtonElement | null>;
  readonly field: RefObject<HTMLInputElement | null>;
};

function VaultFields(props: FieldsProps & { readonly remoteChoice: RemoteChoice }) {
  const t = useT();
  const { choice, remoteChoice, ids, busy } = props;
  const { action, error } = choice;
  return (
    <div className="panel__body setup__fields">
      <p className="field__hint">{t.setup.folderHint}</p>
      <FolderActions
        action={action}
        disabled={busy}
        onChoose={(option) => {
          choice.choose(option);
          remoteChoice.setRemoteError(null);
        }}
      />
      {action === "clone" ? (
        <RemoteLedger
          remote={remoteChoice.remote}
          error={remoteChoice.remoteError}
          errorId={ids.remoteError}
          disabled={busy}
          onOpen={remoteChoice.openSheet}
        />
      ) : null}
      <FolderWhere {...props} />
      {error === "storage" ? (
        <Notice tone="error" title={t.errors.storage}>
          <p id={ids.error}>{t.errors.storageRecovery}</p>
        </Notice>
      ) : null}
      <p className="field__hint">{t.setup.privacy}</p>
    </div>
  );
}

function FolderActions({
  action,
  disabled,
  onChoose,
}: {
  readonly action: VaultFolderAction;
  readonly disabled: boolean;
  readonly onChoose: (action: VaultFolderAction) => void;
}) {
  const t = useT();
  return (
    <fieldset className="fieldset" disabled={disabled}>
      <legend className="sr-only">{t.setup.steps.vault}</legend>
      <div className="choice-list">
        {FOLDER_ACTIONS.map((option) => (
          <label key={option} className="choice">
            <input
              type="radio"
              name="setup-folder-action"
              value={option}
              checked={action === option}
              onChange={() => onChoose(option)}
            />
            <span>{t.setup.folderActions[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function FolderWhere({ choice, home, ids, busy, pick, picker, field }: FieldsProps) {
  const t = useT();
  const folders = window.gloseDesktop?.folders;
  const { action, folder, error } = choice;
  const pathField = <PathField choice={choice} ids={ids} busy={busy} field={field} />;
  const folderError = <FolderErrorLine error={error} errorId={ids.error} />;
  return (
    <div className="setup__where">
      <p className="field__hint" id={ids.hint}>
        {t.setup.folderActionHints[action]}
      </p>
      <dl className="facts">
        <dt>{t.setup.where}</dt>
        <dd>
          <FolderShown path={folder} home={home} />
        </dd>
      </dl>
      {folders === undefined ? null : (
        <div className="button-row">
          <button
            ref={picker}
            type="button"
            className={folder === "" ? "button button--primary" : "button"}
            disabled={busy || pick.picking}
            aria-describedby={error === null ? ids.hint : `${ids.hint} ${ids.error}`}
            onClick={() => void pick.pick()}
          >
            <FolderOpen size={16} aria-hidden="true" />
            {action === "open" && folder === "" ? t.setup.chooseOpen : t.setup.change}
          </button>
        </div>
      )}
      {folders === undefined ? null : folderError}
      {folders === undefined ? (
        <>
          {pathField}
          {folderError}
        </>
      ) : (
        <MoreDetails summary={t.setup.typePath} open={pick.typing} onToggle={pick.setTyping}>
          {pathField}
        </MoreDetails>
      )}
    </div>
  );
}

function FolderErrorLine({
  error,
  errorId,
}: {
  readonly error: FolderError | null;
  readonly errorId: string;
}) {
  const t = useT();
  if (error === null || error === "storage") return null;
  return (
    <p className="field__error" id={errorId}>
      <CircleAlert className="call__icon" aria-hidden="true" />
      {error === "needed" ? t.setup.folderNeeded : t.setup.folderErrors[error]}
    </p>
  );
}

function PathField({
  choice,
  ids,
  busy,
  field,
}: {
  readonly choice: FolderChoice;
  readonly ids: FieldIds;
  readonly busy: boolean;
  readonly field: RefObject<HTMLInputElement | null>;
}) {
  const t = useT();
  const { folder, error } = choice;
  return (
    <div className="field">
      <label className="field__label" htmlFor={ids.folder}>
        {t.setup.folderLabel}
      </label>
      <input
        ref={field}
        id={ids.folder}
        className="input"
        value={folder}
        onChange={(event) => {
          choice.setFolder(event.target.value);
          choice.setError(null);
        }}
        disabled={busy}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={error !== null && error !== "storage"}
        aria-describedby={error === null ? ids.hint : `${ids.hint} ${ids.error}`}
      />
    </div>
  );
}

function VaultFoot({
  action,
  busy,
  ready,
  onBack,
}: {
  readonly action: VaultFolderAction;
  readonly busy: boolean;
  readonly ready: boolean;
  readonly onBack: () => void;
}) {
  const t = useT();
  const cloning = action === "clone";
  return (
    <div className="panel__body setup__foot">
      <button type="button" className="button button--quiet" disabled={busy} onClick={onBack}>
        {t.setup.back}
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

function VaultChosen({
  vault,
  home,
  nextRef,
  onBack,
  onNext,
}: {
  readonly vault: Vault;
  readonly home: string;
  readonly nextRef: RefObject<HTMLButtonElement | null>;
  readonly onBack: () => void;
  readonly onNext: () => void;
}) {
  const t = useT();
  return (
    <>
      <div className="panel__body setup__fields">
        <p>{t.setup.vaultDone}</p>
        <FolderShown path={vault.folder} home={home} />
        <p className="field__hint">{t.setup.vaultFound(vault.sources)}</p>
      </div>
      <div className="panel__body setup__foot">
        <button type="button" className="button button--quiet" onClick={onBack}>
          {t.setup.back}
        </button>
        <button ref={nextRef} type="button" className="button button--primary" onClick={onNext}>
          {t.setup.continue}
        </button>
      </div>
    </>
  );
}

function RemoteLedger({
  remote,
  error,
  errorId,
  disabled,
  onOpen,
}: {
  readonly remote: ChosenRemote | null;
  readonly error: RemoteError | null;
  readonly errorId: string;
  readonly disabled: boolean;
  readonly onOpen: (mode: RemoteSheetMode, from: HTMLButtonElement) => void;
}) {
  const t = useT();
  const repository = remote?.repository ?? null;
  return (
    <div className="setup__remote">
      <dl className="facts">
        <dt>{t.setup.remote.from}</dt>
        <dd>
          {remote === null ? (
            <span className="setup__unset">{t.setup.remote.notChosen}</span>
          ) : (
            <>
              <span className="backup__place">{remotePlace(remote.url).label}</span>
              {repository === null ? null : " "}
              {repository === null ? null : (
                <span className="setup__owner">
                  {repository.shared
                    ? t.setup.remote.sharedBy(repository.owner)
                    : t.setup.remote.yours}
                </span>
              )}
            </>
          )}
        </dd>
      </dl>
      {remote === null ? null : <p className="field__hint">{t.setup.remote.backupNote}</p>}
      {error === null ? null : (
        <p className="field__error" id={errorId} role="alert">
          <CircleAlert className="call__icon" aria-hidden="true" />
          {remoteErrorWords(t, error, repository !== null)}
        </p>
      )}
      <div className="button-row backup__actions setup__remote-actions">
        <button
          type="button"
          className={remote === null ? "button button--primary" : "button"}
          disabled={disabled}
          aria-describedby={error === null ? undefined : errorId}
          onClick={(event) => onOpen("github", event.currentTarget)}
        >
          {remote === null ? t.setup.remote.choose : t.setup.remote.chooseAgain}
        </button>
        <button
          type="button"
          className="button button--quiet"
          disabled={disabled}
          onClick={(event) => onOpen("remote", event.currentTarget)}
        >
          {t.setup.remote.useRemote}
        </button>
      </div>
    </div>
  );
}

export function usePlaceWords(): (path: string, home: string) => string {
  const t = useT();
  return (path, home) => {
    const place = folderPlace(path, home);
    return `${place.name}, ${withinWords(t, place)}`;
  };
}

const withinWords = (t: ReturnType<typeof useT>, place: FolderPlace) => {
  if (place.within._tag === "Home") return t.setup.placeHome(place.within.home);
  if (place.within._tag === "InHome") return t.setup.placeIn(place.within.trail.join(" › "));
  return t.setup.placeIn(place.within.parent);
};

const remoteErrorWords = (t: ReturnType<typeof useT>, error: RemoteError, onGitHub: boolean) => {
  if (error === "missing") return t.setup.remote.missing;
  if (error === "unreachable" && onGitHub) return t.setup.remote.gitHubFailed;
  return t.setup.remote.errors[error];
};

function FolderShown({ path, home }: { readonly path: string; readonly home: string }) {
  const t = useT();
  if (path.trim() === "") return <span className="setup__unset">{t.setup.folderNotChosen}</span>;
  const place = folderPlace(path, home);
  const within = withinWords(t, place);
  return (
    <span className="setup__place">
      <span className="setup__place-name">
        <FolderClosed className="setup__place-icon" aria-hidden="true" />
        <strong>{place.name}</strong> <span className="setup__place-within">{within}</span>
      </span>
      <span className="setup__place-path">{path}</span>
    </span>
  );
}
