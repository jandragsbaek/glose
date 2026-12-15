import { useAtomSet } from "@effect/atom-react";
import {
  DEFAULT_BACKUP_REPOSITORY,
  GITHUB_REPOSITORY_NAME,
  RemoteRefusedReason,
} from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { CircleAlert } from "lucide-react";
import { type SubmitEvent, type ReactNode, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { disconnectGitHubAtom } from "../state/github.ts";
import { backUpToGitHubAtom, setRemoteAtom } from "../state/versions.ts";

const isRefusedReason = Schema.is(RemoteRefusedReason);

const refusalOf = (exit: Exit.Exit<unknown, unknown>): RemoteRefusedReason | null => {
  if (Exit.isSuccess(exit)) return null;
  const error = Cause.findErrorOption(exit.cause);
  return Option.isSome(error) &&
    typeof error.value === "object" &&
    error.value !== null &&
    "_tag" in error.value &&
    error.value._tag === "RemoteRefused" &&
    "reason" in error.value &&
    isRefusedReason(error.value.reason)
    ? error.value.reason
    : null;
};

export function SheetFoot({ children }: { readonly children: ReactNode }) {
  return <div className="button-row sheet__foot">{children}</div>;
}

function RefusedLine({
  id,
  reason,
}: {
  readonly id: string;
  readonly reason: RemoteRefusedReason | "failed";
}) {
  const t = useT();
  return (
    <p className="field__error" id={id} role="alert">
      <CircleAlert className="call__icon" aria-hidden="true" />
      {reason === "failed" ? t.errors.unexpected : t.backup.refused[reason]}
    </p>
  );
}

function RepositoryProblem({
  id,
  problem,
}: {
  readonly id: string;
  readonly problem: RemoteRefusedReason | "failed" | "invalid";
}) {
  const t = useT();
  if (problem !== "invalid") return <RefusedLine id={id} reason={problem} />;
  return (
    <p className="field__error" id={id} role="alert">
      <CircleAlert className="call__icon" aria-hidden="true" />
      {t.backup.repositoryInvalid}
    </p>
  );
}

function SignedIn({
  login,
  onOtherAccount,
}: {
  readonly login: string;
  readonly onOtherAccount: () => void;
}) {
  const t = useT();
  return (
    <p>
      {t.backup.signedIn(login)}{" "}
      <button type="button" className="link-button" onClick={onOtherAccount}>
        {t.backup.otherAccount}
      </button>
    </p>
  );
}

function RepositoryFoot({
  busy,
  onCancel,
}: {
  readonly busy: boolean;
  readonly onCancel: () => void;
}) {
  const t = useT();
  return (
    <SheetFoot>
      <button type="submit" className="button button--primary" disabled={busy}>
        {busy ? t.backup.backingUp : t.backup.backUp}
      </button>
      <button type="button" className="button button--quiet sheet__cancel" onClick={onCancel}>
        {t.backup.cancel}
      </button>
    </SheetFoot>
  );
}

export function RepositoryForm({
  login,
  onDone,
  onCancel,
}: {
  readonly login: string;
  readonly onDone: () => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const backUp = useAtomSet(backUpToGitHubAtom, { mode: "promiseExit" });
  const disconnect = useAtomSet(disconnectGitHubAtom);
  const [name, setName] = useState(DEFAULT_BACKUP_REPOSITORY);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<RemoteRefusedReason | "failed" | "invalid" | null>(null);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!GITHUB_REPOSITORY_NAME.test(trimmed)) {
      setProblem("invalid");
      return;
    }
    setBusy(true);
    setProblem(null);
    const exit = await backUp({ payload: { name: trimmed } });
    setBusy(false);
    if (Exit.isSuccess(exit)) onDone();
    else setProblem(refusalOf(exit) ?? "failed");
  };

  return (
    <form className="sheet__form" onSubmit={(event) => void submit(event)} noValidate>
      <SignedIn login={login} onOtherAccount={() => disconnect({ payload: undefined })} />
      <div className="field">
        <label className="field__label" htmlFor={inputId}>
          {t.backup.repository}
        </label>
        <input
          id={inputId}
          className="input backup__name"
          value={name}
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={problem === null ? undefined : true}
          aria-describedby={problem === null ? hintId : `${errorId} ${hintId}`}
          onChange={(event) => {
            setName(event.target.value);
            if (problem !== null) setProblem(null);
          }}
        />
        {problem === null ? null : <RepositoryProblem id={errorId} problem={problem} />}
        <p className="field__hint" id={hintId}>
          {t.backup.repositoryHint}
        </p>
      </div>
      <RepositoryFoot busy={busy} onCancel={onCancel} />
    </form>
  );
}

export function RemoteForm({
  onDone,
  onCancel,
}: {
  readonly onDone: () => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const hintId = useId();
  const errorId = useId();
  const setRemote = useAtomSet(setRemoteAtom, { mode: "promiseExit" });
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<RemoteRefusedReason | "failed" | null>(null);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (url.trim() === "") return;
    setBusy(true);
    setProblem(null);
    const exit = await setRemote({ payload: { url: url.trim() } });
    setBusy(false);
    if (Exit.isSuccess(exit)) onDone();
    else setProblem(refusalOf(exit) ?? "failed");
  };

  return (
    <RemoteUrlForm
      intro={t.backup.remoteIntro}
      url={url}
      onUrl={setUrl}
      busy={busy}
      describedBy={problem === null ? hintId : `${errorId} ${hintId}`}
      problem={problem === null ? null : <RefusedLine id={errorId} reason={problem} />}
      onEdit={() => setProblem(null)}
      onSubmit={submit}
      onCancel={onCancel}
    />
  );
}

export function RemoteUrlForm({
  intro,
  url,
  onUrl,
  busy,
  describedBy,
  problem,
  onEdit,
  onSubmit,
  onCancel,
}: {
  readonly intro: string;
  readonly url: string;
  readonly onUrl: (url: string) => void;
  readonly busy: boolean;
  readonly describedBy: string | undefined;
  readonly problem: ReactNode;
  readonly onEdit: () => void;
  readonly onSubmit: (event: SubmitEvent) => Promise<void>;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <form className="sheet__form" onSubmit={(event) => void onSubmit(event)}>
      <p>{intro}</p>
      <div className="field">
        <label className="field__label" htmlFor={id}>
          {t.backup.remoteUrl}
        </label>
        <input
          id={id}
          className="input"
          data-debug-secret=""
          value={url}
          required
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          placeholder={t.backup.remotePlaceholder}
          aria-invalid={problem === null ? undefined : true}
          aria-describedby={describedBy}
          onChange={(event) => {
            onUrl(event.target.value);
            if (problem !== null) onEdit();
          }}
        />
        {problem}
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
