import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  type GitHubRepository,
  type GitHubStatus,
  VaultRemoteUnavailableReason,
} from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { CircleAlert, Waypoints } from "lucide-react";
import { type SubmitEvent, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import {
  cancelGitHubAtom,
  disconnectGitHubAtom,
  gitHubRepositoriesAtom,
  gitHubStatusAtom,
} from "../state/github.ts";
import { checkRemoteAtom } from "../state/vault.ts";
import { ConnectStep, SheetFoot } from "./Backup.tsx";
import { Flourish, Notice } from "./ui.tsx";

type Listing = AsyncResult.AsyncResult<ReadonlyArray<GitHubRepository>, unknown>;

export interface ChosenRemote {
  readonly url: string;
  readonly repository: GitHubRepository | null;
}

export type RemoteSheetMode = "github" | "remote";

const isRemoteReason = Schema.is(VaultRemoteUnavailableReason);

export const remoteFailureOf = (
  exit: Exit.Exit<unknown, unknown>,
): VaultRemoteUnavailableReason | null => {
  if (Exit.isSuccess(exit)) return null;
  const error = Cause.findErrorOption(exit.cause);
  return Option.isSome(error) &&
    typeof error.value === "object" &&
    error.value !== null &&
    "_tag" in error.value &&
    error.value._tag === "VaultRemoteUnavailable" &&
    "reason" in error.value &&
    isRemoteReason(error.value.reason)
    ? error.value.reason
    : null;
};

const stepOf = (mode: RemoteSheetMode, github: GitHubStatus | null) => {
  if (mode !== "github") return null;
  return github?._tag === "Connected" ? 2 : 1;
};

function SheetStep({
  mode,
  github,
  act,
}: {
  readonly mode: RemoteSheetMode;
  readonly github: GitHubStatus | null;
  readonly act: {
    readonly onMode: (mode: RemoteSheetMode) => void;
    readonly onChoose: (chosen: ChosenRemote) => void;
    readonly close: () => void;
  };
}) {
  const t = useT();
  if (mode === "remote") return <RemoteForm onChoose={act.onChoose} onCancel={act.close} />;
  if (github === null) return <p className="status">{t.common.loading}</p>;
  if (github._tag === "Connected") {
    return <RepositoryStep login={github.login} onChoose={act.onChoose} onCancel={act.close} />;
  }
  return (
    <ConnectStep
      status={github}
      intro={t.setup.remote.intro}
      codeIntro={t.setup.remote.codeIntro}
      onUseRemote={() => act.onMode("remote")}
      onCancel={act.close}
    />
  );
}

export function RemoteVaultSheet({
  mode,
  onMode,
  onChoose,
  onClose,
}: {
  readonly mode: RemoteSheetMode;
  readonly onMode: (mode: RemoteSheetMode) => void;
  readonly onChoose: (chosen: ChosenRemote) => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  const titleId = useId();
  const github = AsyncResult.getOrElse(useAtomValue(gitHubStatusAtom), () => null);
  const cancel = useAtomSet(cancelGitHubAtom);

  const close = () => {
    if (github?._tag === "Connecting") cancel({ payload: undefined });
    onClose();
  };

  const step = stepOf(mode, github);

  return (
    <dialog
      className="sheet"
      aria-labelledby={titleId}
      ref={(node) => {
        if (node !== null && !node.open) node.showModal();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="panel" data-initial="rubric">
        <div className="panel__head">
          <h2 className="panel__title" id={titleId}>
            {mode === "github" ? t.setup.remote.title : t.setup.remote.useRemote}
          </h2>
          {step === null ? null : <span className="panel__meta">{t.backup.step(step, 2)}</span>}
        </div>
        <div className="panel__rule" aria-hidden="true">
          <Flourish />
        </div>
        <div className="panel__body sheet__body">
          <SheetStep mode={mode} github={github} act={{ onMode, onChoose, close }} />
        </div>
      </div>
    </dialog>
  );
}

function RepositoryStep({
  login,
  onChoose,
  onCancel,
}: {
  readonly login: string;
  readonly onChoose: (chosen: ChosenRemote) => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const listing = useAtomValue(gitHubRepositoriesAtom(login));
  const retry = useAtomRefresh(gitHubRepositoriesAtom(login));
  const disconnect = useAtomSet(disconnectGitHubAtom);
  const [chosen, setChosen] = useState<string | null>(null);

  const repositories = AsyncResult.getOrElse(listing, () => []);
  const current = chosen ?? repositories.find((repository) => repository.vault)?.url ?? null;
  const picked = repositories.find((repository) => repository.url === current) ?? null;

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (picked !== null) onChoose({ url: picked.url, repository: picked });
  };

  return (
    <form className="sheet__form" onSubmit={submit}>
      <p>
        {t.backup.signedIn(login)}{" "}
        <button
          type="button"
          className="link-button"
          onClick={() => disconnect({ payload: undefined })}
        >
          {t.backup.otherAccount}
        </button>
      </p>
      <RepositoryListing
        listing={listing}
        retry={retry}
        list={{ repositories, chosen: current, onChange: setChosen }}
      />
      <SheetFoot>
        <button type="submit" className="button button--primary" disabled={picked === null}>
          {t.setup.remote.useThis}
        </button>
        <button type="button" className="button button--quiet sheet__cancel" onClick={onCancel}>
          {t.backup.cancel}
        </button>
      </SheetFoot>
    </form>
  );
}

function RepositoryListing({
  listing,
  retry,
  list,
}: {
  readonly listing: Listing;
  readonly retry: () => void;
  readonly list: {
    readonly repositories: ReadonlyArray<GitHubRepository>;
    readonly chosen: string | null;
    readonly onChange: (url: string) => void;
  };
}) {
  const t = useT();
  if (AsyncResult.isInitial(listing) || (listing.waiting && !AsyncResult.isSuccess(listing))) {
    return (
      <p className="live" role="status">
        {t.common.loading}
      </p>
    );
  }
  if (AsyncResult.isSuccess(listing)) {
    return list.repositories.length === 0 ? (
      <p className="empty">{t.setup.remote.none}</p>
    ) : (
      <RepositoryList
        repositories={list.repositories}
        chosen={list.chosen}
        onChange={list.onChange}
      />
    );
  }
  return (
    <Notice tone="warning">
      <p>{t.setup.remote.listFailed}</p>
      <button type="button" className="button" onClick={retry}>
        {t.common.retry}
      </button>
    </Notice>
  );
}

function RepositoryList({
  repositories,
  chosen,
  onChange,
}: {
  readonly repositories: ReadonlyArray<GitHubRepository>;
  readonly chosen: string | null;
  readonly onChange: (url: string) => void;
}) {
  const t = useT();
  const name = useId();
  const hintId = useId();
  const vaults = repositories.filter((repository) => repository.vault);
  const others = repositories.filter((repository) => !repository.vault);
  const otherChosen = others.some((repository) => repository.url === chosen);

  const row = (repository: GitHubRepository) => (
    <label key={repository.url} className="repo">
      <input
        type="radio"
        name={name}
        value={repository.url}
        checked={repository.url === chosen}
        autoFocus={repository.url === chosen}
        onChange={() => onChange(repository.url)}
      />
      <span className="repo__main">
        <span className="call repo__name">{repository.fullName}</span>
        {repository.pushedAt === null ? null : (
          <span className="repo__meta">
            {t.setup.remote.updated(new Date(repository.pushedAt))}
          </span>
        )}
      </span>
      <span className="repo__side">
        {repository.vault ? (
          <span className="repo__vault">
            <Waypoints className="repo__vault-icon" aria-hidden="true" />
            {t.setup.remote.vault}
          </span>
        ) : null}
        <span className="repo__owner">
          {repository.shared ? t.setup.remote.sharedBy(repository.owner) : t.setup.remote.yours}
        </span>
      </span>
    </label>
  );

  return (
    <fieldset className="repo-list" aria-describedby={hintId}>
      <legend className="field__label">{t.setup.remote.chooseVault}</legend>
      <p className="field__hint" id={hintId}>
        {t.setup.remote.listHint}
      </p>
      {vaults.length === 0 ? null : <div className="repo-list__rows">{vaults.map(row)}</div>}
      {others.length === 0 ? null : (
        <details className="repo-others" open={vaults.length === 0 || otherChosen}>
          <summary className="repo-others__summary">{t.setup.remote.others(others.length)}</summary>
          <p className="field__hint">{t.setup.remote.othersHint}</p>
          <div className="repo-list__rows">{others.map(row)}</div>
        </details>
      )}
    </fieldset>
  );
}

function useRemoteCheck(onChoose: (chosen: ChosenRemote) => void) {
  const check = useAtomSet(checkRemoteAtom, { mode: "promiseExit" });
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<VaultRemoteUnavailableReason | "failed" | null>(null);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const trimmed = url.trim();
    if (trimmed === "") return;
    setBusy(true);
    setProblem(null);
    const exit = await check({ payload: { url: trimmed } });
    setBusy(false);
    if (Exit.isSuccess(exit)) onChoose({ url: trimmed, repository: null });
    else setProblem(remoteFailureOf(exit) ?? "failed");
  };

  return { url, setUrl, busy, problem, setProblem, submit };
}

function RemoteForm({
  onChoose,
  onCancel,
}: {
  readonly onChoose: (chosen: ChosenRemote) => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const inputId = useId();
  const errorId = useId();
  const { url, setUrl, busy, problem, setProblem, submit } = useRemoteCheck(onChoose);

  return (
    <form className="sheet__form" onSubmit={(event) => void submit(event)}>
      <p>{t.setup.remote.remoteIntro}</p>
      <div className="field">
        <label className="field__label" htmlFor={inputId}>
          {t.backup.remoteUrl}
        </label>
        <input
          id={inputId}
          className="input"
          data-debug-secret=""
          value={url}
          required
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          placeholder={t.backup.remotePlaceholder}
          aria-invalid={problem === null ? undefined : true}
          aria-describedby={problem === null ? undefined : errorId}
          onChange={(event) => {
            setUrl(event.target.value);
            if (problem !== null) setProblem(null);
          }}
        />
        {problem === null ? null : (
          <p className="field__error" id={errorId} role="alert">
            <CircleAlert className="call__icon" aria-hidden="true" />
            {problem === "failed" ? t.errors.unexpected : t.setup.remote.errors[problem]}
          </p>
        )}
      </div>
      <SheetFoot>
        <button
          type="submit"
          className="button button--primary"
          disabled={busy || url.trim() === ""}
        >
          {busy ? t.backup.checking : t.backup.useThisRemote}
        </button>
        <button type="button" className="button button--quiet sheet__cancel" onClick={onCancel}>
          {t.backup.cancel}
        </button>
      </SheetFoot>
    </form>
  );
}
