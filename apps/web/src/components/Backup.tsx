/* oxlint-disable jandragsbaek/max-file-lines -- the Backup panel with its connect sheet; move the sheet out next */
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { GITHUB_SIGNUP_URL, type GitHubStatus, type VersionsStatus } from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Check, Copy, ExternalLink, TriangleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";

import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import {
  cancelGitHubAtom,
  connectGitHubAtom,
  disconnectGitHubAtom,
  gitHubStatusAtom,
} from "../state/github.ts";
import {
  backupSheetAtom,
  type BackupSheetMode,
  removeRemoteAtom,
  versionsStatusAtom,
} from "../state/versions.ts";
import { RemoteForm, RepositoryForm, SheetFoot } from "./BackupForms.tsx";
import { usesGitHubSignIn, VersionsProblem } from "./VersionsProblem.tsx";
import { Flourish, Notice, Panel } from "./ui.tsx";

export { SheetFoot } from "./BackupForms.tsx";

type On = Extract<VersionsStatus, { _tag: "On" }>;

const dayOf = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const isToday = (date: Date) => dayOf(date) === dayOf(new Date());

export const remotePlace = (url: string): { label: string; href: string | null } => {
  const github =
    /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/iu.exec(url) ??
    /^(?:ssh:\/\/)?git@github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/iu.exec(url);
  if (github !== null) {
    return { label: `github.com/${github[1]}`, href: `https://github.com/${github[1]}` };
  }
  return { label: url.replace(/^https?:\/\//iu, ""), href: null };
};

function Place({ url }: { readonly url: string }) {
  const place = remotePlace(url);
  return place.href === null ? (
    <span className="backup__place">{place.label}</span>
  ) : (
    <a className="backup__place" href={place.href} target="_blank" rel="noreferrer">
      {place.label}
    </a>
  );
}

function useVersions() {
  return AsyncResult.getOrElse(useAtomValue(versionsStatusAtom), () => null);
}

function useGitHub() {
  return AsyncResult.getOrElse(useAtomValue(gitHubStatusAtom), () => null);
}

export function useOpenBackup() {
  const setSheet = useAtomSet(backupSheetAtom);
  return (mode: BackupSheetMode) => setSheet(mode);
}

export function BackupPanel() {
  const t = useT();
  const status = useVersions();
  return (
    <Panel title={t.backup.title} initial="accent" level={3}>
      <div className="panel__body">
        <BackupState status={status} />
      </div>
    </Panel>
  );
}

function BackupState({ status }: { readonly status: VersionsStatus | null }) {
  const t = useT();
  if (status === null) return <p className="status">{t.common.loading}</p>;
  if (status._tag === "Off") return <p className="empty">{t.versions.offReasons[status.reason]}</p>;
  if (status.remoteUrl === null) return <NotBackedUp status={status} />;
  return <BackedUp status={status} remoteUrl={status.remoteUrl} />;
}

function NotBackedUp({ status }: { readonly status: On }) {
  const t = useT();
  const open = useOpenBackup();
  const saved = status.savedAt === null ? null : new Date(status.savedAt);
  return (
    <>
      <dl className="facts">
        <dt>{t.backup.versions}</dt>
        <dd>{t.backup.onlyHere}</dd>
        <dt>{t.backup.lastSaved}</dt>
        <dd>{saved === null ? t.versions.notSavedYet : t.backup.savedAt(saved, isToday(saved))}</dd>
      </dl>
      <p className="inline-warning">
        <TriangleAlert className="notice__icon" aria-hidden="true" />
        <span>{t.backup.risk}</span>
      </p>
      <div className="button-row backup__actions">
        <button type="button" className="button button--primary" onClick={() => open("github")}>
          {t.backup.backUpToGitHub}
        </button>
        <button type="button" className="button button--quiet" onClick={() => open("remote")}>
          {t.backup.useRemote}
        </button>
      </div>
    </>
  );
}

function GitHubAccount({
  github,
  remoteUrl,
  onDisconnect,
  onConnect,
}: {
  readonly github: GitHubStatus | null;
  readonly remoteUrl: string;
  readonly onDisconnect: () => void;
  readonly onConnect: () => void;
}) {
  const t = useT();
  if (github?._tag === "Connected") {
    return (
      <>
        <dt>{t.backup.github}</dt>
        <dd className="backup__account">
          {github.login}
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={onDisconnect}
          >
            {t.backup.disconnectGitHub}
          </button>
        </dd>
      </>
    );
  }
  if (usesGitHubSignIn(remoteUrl) && github?._tag === "Disconnected") {
    return (
      <>
        <dt>{t.backup.github}</dt>
        <dd className="backup__account">
          {t.backup.notConnected}
          <button type="button" className="link-button" onClick={onConnect}>
            {t.backup.connect}
          </button>
        </dd>
      </>
    );
  }
  return null;
}

function StopConfirm({
  remoteUrl,
  busy,
  onStop,
  onKeep,
}: {
  readonly remoteUrl: string;
  readonly busy: boolean;
  readonly onStop: () => void;
  readonly onKeep: () => void;
}) {
  const t = useT();
  return (
    <div className="backup__confirm" role="group" aria-label={t.backup.stop}>
      <p>{t.backup.stopQuestion(remotePlace(remoteUrl).label)}</p>
      <div className="button-row">
        <button type="button" className="button" disabled={busy} onClick={onStop}>
          {t.backup.stop}
        </button>
        <button type="button" className="button button--quiet" autoFocus onClick={onKeep}>
          {t.backup.keep}
        </button>
      </div>
    </div>
  );
}

function BackedUp({ status, remoteUrl }: { readonly status: On; readonly remoteUrl: string }) {
  const t = useT();
  const github = useGitHub();
  const disconnect = useAtomSet(disconnectGitHubAtom);
  const open = useOpenBackup();
  const remove = useAtomSet(removeRemoteAtom, { mode: "promiseExit" });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const synced = status.syncedAt === null ? null : new Date(status.syncedAt);

  const stop = async () => {
    setBusy(true);
    await remove({ payload: undefined });
    setBusy(false);
    setAsking(false);
  };

  return (
    <>
      <VersionsProblem status={status} className="backup__problem" />
      <dl className="facts">
        <dt>{t.backup.backedUpTo}</dt>
        <dd>
          <Place url={remoteUrl} />
        </dd>
        <dt>{t.backup.lastSync}</dt>
        <dd>
          {synced === null ? t.versions.notSynced : t.backup.savedAt(synced, isToday(synced))}
          {status.unpushed > 0 ? <> {t.versions.unpushed(status.unpushed)}</> : null}
        </dd>
        <GitHubAccount
          github={github}
          remoteUrl={remoteUrl}
          onDisconnect={() => disconnect({ payload: undefined })}
          onConnect={() => open("github")}
        />
      </dl>
      {asking ? (
        <StopConfirm
          remoteUrl={remoteUrl}
          busy={busy}
          onStop={() => void stop()}
          onKeep={() => setAsking(false)}
        />
      ) : (
        <div className="button-row backup__actions">
          <button type="button" className="button button--quiet" onClick={() => setAsking(true)}>
            {t.backup.stop}
          </button>
        </div>
      )}
    </>
  );
}

export function BackupSheet() {
  const [mode, setMode] = useAtom(backupSheetAtom);
  return mode === null ? null : (
    <Sheet mode={mode} onClose={() => setMode(null)} onMode={setMode} />
  );
}

const stepOf = (mode: BackupSheetMode, done: boolean, github: GitHubStatus | null) => {
  if (mode !== "github" || done) return null;
  return github?._tag === "Connected" ? 2 : 1;
};

function SheetBody({
  mode,
  done,
  reconnected,
  github,
  onLeave,
  onDone,
  onUseRemote,
  onCancel,
}: {
  readonly mode: BackupSheetMode;
  readonly done: boolean;
  readonly reconnected: boolean;
  readonly github: GitHubStatus | null;
  readonly onLeave: () => void;
  readonly onDone: () => void;
  readonly onUseRemote: () => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  if (done) return <Done mode={mode} reconnected={reconnected} onClose={onLeave} />;
  if (mode === "remote") return <RemoteForm onDone={onDone} onCancel={onCancel} />;
  if (github === null) return <p className="status">{t.common.loading}</p>;
  if (github._tag === "Connected") {
    return <RepositoryForm login={github.login} onDone={onDone} onCancel={onCancel} />;
  }
  return (
    <ConnectStep
      status={github}
      intro={t.backup.intro}
      codeIntro={t.backup.codeIntro}
      onUseRemote={onUseRemote}
      onCancel={onCancel}
    />
  );
}

function SheetHead({
  titleId,
  mode,
  step,
}: {
  readonly titleId: string;
  readonly mode: BackupSheetMode;
  readonly step: number | null;
}) {
  const t = useT();
  return (
    <div className="panel__head">
      <h2 className="panel__title" id={titleId}>
        {mode === "github" ? t.backup.backUpToGitHub : t.backup.useRemote}
      </h2>
      {step === null ? null : <span className="panel__meta">{t.backup.step(step, 2)}</span>}
    </div>
  );
}

function useReconnected(
  mode: BackupSheetMode,
  versions: VersionsStatus | null,
  github: GitHubStatus | null,
) {
  const [hadGitHubRemote] = useState(
    () =>
      versions?._tag === "On" &&
      versions.remoteUrl !== null &&
      usesGitHubSignIn(versions.remoteUrl),
  );
  const [signedOut, setSignedOut] = useState(false);
  if (!signedOut && github !== null && github._tag !== "Connected") setSignedOut(true);
  return mode === "github" && hadGitHubRemote && signedOut && github?._tag === "Connected";
}

function Sheet({
  mode,
  onClose,
  onMode: setSheet,
}: {
  readonly mode: BackupSheetMode;
  readonly onClose: () => void;
  readonly onMode: (mode: BackupSheetMode) => void;
}) {
  const titleId = useId();
  const github = useGitHub();
  const versions = useVersions();
  const cancel = useAtomSet(cancelGitHubAtom);
  const [chosenDone, setDone] = useState(false);
  const reconnected = useReconnected(mode, versions, github);
  const done = chosenDone || reconnected;

  const dialog = useRef<HTMLDialogElement | null>(null);

  const leave = () => {
    dialog.current?.close();
    onClose();
  };

  const close = () => {
    if (github?._tag === "Connecting") cancel({ payload: undefined });
    leave();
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
        close();
      }}
    >
      <div className="panel" data-initial="rubric">
        <SheetHead titleId={titleId} mode={mode} step={stepOf(mode, done, github)} />
        <div className="panel__rule" aria-hidden="true">
          <Flourish />
        </div>
        <div className="panel__body sheet__body">
          <SheetBody
            mode={mode}
            done={done}
            reconnected={reconnected}
            github={github}
            onLeave={leave}
            onDone={() => setDone(true)}
            onUseRemote={() => setSheet("remote")}
            onCancel={close}
          />
        </div>
      </div>
    </dialog>
  );
}

function ConnectWaiting({
  status,
  codeIntro,
  onCancel,
}: {
  readonly status: Extract<GitHubStatus, { _tag: "Connecting" }>;
  readonly codeIntro: string;
  readonly onCancel: () => void;
}) {
  const t = useT();
  return (
    <>
      <p>{codeIntro}</p>
      <CodeRow code={status.userCode} />
      <p className="live backup__waiting" role="status">
        {t.backup.waiting}
      </p>
      <SheetFoot>
        <a className="button" href={status.verificationUri} target="_blank" rel="noreferrer">
          <ExternalLink className="button__icon" aria-hidden="true" />
          {t.backup.openAgain}
        </a>
        <button type="button" className="button button--quiet sheet__cancel" onClick={onCancel}>
          {t.backup.cancel}
        </button>
      </SheetFoot>
    </>
  );
}

export function ConnectStep({
  status,
  intro,
  codeIntro,
  onUseRemote,
  onCancel,
}: {
  readonly status: Exclude<GitHubStatus, { _tag: "Connected" }>;
  readonly intro: string;
  readonly codeIntro: string;
  readonly onUseRemote: () => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const connect = useAtomSet(connectGitHubAtom);

  if (status._tag === "Unavailable") {
    return (
      <>
        <p>{t.backup.unavailable}</p>
        <SheetFoot>
          <button type="button" className="button button--primary" autoFocus onClick={onUseRemote}>
            {t.backup.useRemote}
          </button>
          <button type="button" className="button button--quiet" onClick={onCancel}>
            {t.backup.cancel}
          </button>
        </SheetFoot>
      </>
    );
  }

  if (status._tag === "Connecting") {
    return <ConnectWaiting status={status} codeIntro={codeIntro} onCancel={onCancel} />;
  }

  return (
    <>
      <p>{intro}</p>
      {status.problem === null ? null : (
        <Notice tone="warning">
          <p>{t.backup.problems[status.problem]}</p>
        </Notice>
      )}
      <SheetFoot>
        <button
          type="button"
          className="button button--primary"
          autoFocus
          onClick={() => connect({ payload: undefined })}
        >
          {t.backup.connect}
        </button>
        <span className="backup__signup">
          {t.backup.noAccount}{" "}
          <a href={GITHUB_SIGNUP_URL} target="_blank" rel="noreferrer">
            {t.backup.createAccount}
          </a>
        </span>
        <button type="button" className="button button--quiet sheet__cancel" onClick={onCancel}>
          {t.backup.cancel}
        </button>
      </SheetFoot>
    </>
  );
}

function CodeRow({ code }: { readonly code: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="backup__code-row">
      <span className="backup__code" aria-label={`${t.backup.code}: ${code.split("").join(" ")}`}>
        {code}
      </span>
      <button
        type="button"
        className="button"
        autoFocus
        onClick={() => {
          void navigator.clipboard.writeText(code).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? (
          <Check className="button__icon backup__copied" aria-hidden="true" />
        ) : (
          <Copy className="button__icon" aria-hidden="true" />
        )}
        {copied ? t.backup.copied : t.backup.copy}
      </button>
    </div>
  );
}

function doneMessage(t: Messages, mode: BackupSheetMode, reconnected: boolean) {
  if (reconnected) return t.backup.reconnected;
  return mode === "github" ? t.backup.done : t.backup.remoteDone;
}

function Done({
  mode,
  reconnected,
  onClose,
}: {
  readonly mode: BackupSheetMode;
  readonly reconnected: boolean;
  readonly onClose: () => void;
}) {
  const t = useT();
  const status = useVersions();
  const url = status?._tag === "On" ? status.remoteUrl : null;
  return (
    <>
      <p className="backup__done" role="status">
        <Check className="backup__done-icon" aria-hidden="true" />
        <span>{doneMessage(t, mode, reconnected)}</span>
      </p>
      {url === null ? null : (
        <p className="backup__done-place">
          <Place url={url} />
        </p>
      )}
      <SheetFoot>
        <button type="button" className="button button--primary" autoFocus onClick={onClose}>
          {t.backup.close}
        </button>
      </SheetFoot>
    </>
  );
}
