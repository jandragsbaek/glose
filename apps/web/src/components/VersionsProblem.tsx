import { useAtomSet } from "@effect/atom-react";
import type { SyncFailure, SyncNowResult, VersionsStatus } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { disconnectGitHubAtom } from "../state/github.ts";
import { backupSheetAtom, syncNowAtom } from "../state/versions.ts";
import { Notice } from "./ui.tsx";

type On = Extract<VersionsStatus, { _tag: "On" }>;

const isToday = (date: Date) => date.toDateString() === new Date().toDateString();

export const usesGitHubSignIn = (url: string) => /^https:\/\/github\.com\//iu.test(url);

export function VersionsProblem({
  status,
  className,
}: {
  readonly status: On;
  readonly className: string;
}) {
  const t = useT();
  const syncNow = useAtomSet(syncNowAtom, { mode: "promiseExit" });
  const root = useRef<HTMLDivElement | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SyncNowResult | null>(null);

  const sync = async () => {
    setSending(true);
    setResult(null);
    const exit = await syncNow({ payload: undefined });
    setSending(false);
    const outcome = Exit.isSuccess(exit) ? exit.value : "failed";
    setResult(outcome);
    if (outcome === "synced") root.current?.focus();
  };

  const failure = status.problem === "sync-failed" ? status.syncFailure : null;
  return (
    <div ref={root} tabIndex={-1} className="versions-problem">
      <span className="sr-only" role="status">
        {result === null ? null : t.versions.failure.results[result]}
      </span>
      {status.problem === null ? null : (
        <div className={className}>
          {failure === null ? (
            <Notice tone="warning" title={t.versions.problemsShort[status.problem]}>
              <p>{t.versions.problems[status.problem]}</p>
            </Notice>
          ) : (
            <SyncFailed
              failure={failure}
              github={status.remoteUrl !== null && usesGitHubSignIn(status.remoteUrl)}
              busy={sending || status.activity !== "idle"}
              onSync={() => void sync()}
            />
          )}
        </div>
      )}
    </div>
  );
}

const GITHUB_FIXES = new Set<SyncFailure["cause"]>(["sign-in", "denied", "not-found"]);

function SyncFailed({
  failure,
  github,
  busy,
  onSync,
}: {
  readonly failure: SyncFailure;
  readonly github: boolean;
  readonly busy: boolean;
  readonly onSync: () => void;
}) {
  const t = useT();
  const openBackup = useAtomSet(backupSheetAtom);
  const disconnect = useAtomSet(disconnectGitHubAtom, { mode: "promiseExit" });
  const connectAgain = async () => {
    await disconnect({ payload: undefined });
    openBackup("github");
  };
  const words = t.versions.failure;
  const tried = new Date(failure.at);
  const reconnect = github && GITHUB_FIXES.has(failure.cause);
  return (
    <Notice tone="warning" title={words.titles[failure.cause](github)}>
      <div className="sync-failure">
        <p>
          {words.safe} {words.fixes[failure.cause](github, failure.file)}
        </p>
        <p className="sync-failure__tried">{words.tried(tried, isToday(tried), failure.step)}</p>
        <div className="button-row">
          {reconnect ? (
            <button
              type="button"
              className="button button--primary button--small"
              onClick={() => void connectAgain()}
            >
              {words.connect}
            </button>
          ) : null}
          <button
            type="button"
            className={`button button--small${reconnect ? "" : " button--primary"}`}
            disabled={busy}
            onClick={onSync}
          >
            {busy ? words.syncing : words.syncNow}
          </button>
        </div>
        <TechnicalDetails failure={failure} />
      </div>
    </Notice>
  );
}

function TechnicalDetails({ failure }: { readonly failure: SyncFailure }) {
  const t = useT();
  const words = t.versions.failure;
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [open, setOpen] = useState(false);
  const shown = copy === "failed" ? failure.report : failure.gitMessage;
  return (
    <div className="sync-failure__more">
      <details
        className="sync-failure__details"
        open={open || copy === "failed"}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="sync-failure__summary">{words.details}</summary>
        {copy === "failed" ? (
          <p className="sync-failure__copy-failed" role="alert">
            {words.copyFailed}
          </p>
        ) : null}
        <pre className="sync-failure__said" tabIndex={0} aria-label={words.gitSaid}>
          {shown}
        </pre>
      </details>
      <button
        type="button"
        className="link-button sync-failure__copy"
        onClick={() => {
          navigator.clipboard.writeText(failure.report).then(
            () => {
              setCopy("copied");
              window.setTimeout(() => setCopy("idle"), 2000);
            },
            () => setCopy("failed"),
          );
        }}
      >
        {copy === "copied" ? (
          <Check className="button__icon sync-failure__copied" aria-hidden="true" />
        ) : (
          <Copy className="button__icon" aria-hidden="true" />
        )}
        <span aria-live="polite">{copy === "copied" ? words.copied : words.copy}</span>
      </button>
    </div>
  );
}
