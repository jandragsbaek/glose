import { useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  type UpdatesProblem,
  type UpdatesStatus,
  updatesNextStep,
  type VersionsStatus,
} from "@glose/contracts";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
  Check,
  ChevronUp,
  Download,
  FolderClosed,
  GitCommitHorizontal,
  RefreshCw,
  RotateCw,
  TriangleAlert,
} from "lucide-react";
import { type SubmitEvent, type ReactNode, useId, useState, useSyncExternalStore } from "react";

import { lastName, parentOf } from "../domain/folderPlace.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { desktopUpdates, updatesStatusAtom } from "../state/updates.ts";
import { endDayAtom, versionsStatusAtom } from "../state/versions.ts";
import { settingsAtom } from "../state/vault.ts";
import { remotePlace } from "../domain/remotePlace.ts";
import { useOpenBackup } from "./Backup.tsx";
import { DebugReportItem } from "./DebugReport.tsx";
import { Panel } from "./ui.tsx";
import { VaultChooser } from "./Vaults.tsx";
import { usePlaceWithin } from "./VaultPlace.tsx";
import { VersionsProblem } from "./VersionsProblem.tsx";
import { WebsiteItem } from "./WebsiteStatus.tsx";

type On = Extract<VersionsStatus, { _tag: "On" }>;

const dayOf = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

function useToday() {
  return useSyncExternalStore(
    (onChange) => {
      const timer = window.setInterval(onChange, 60_000);
      return () => window.clearInterval(timer);
    },
    () => dayOf(new Date()),
  );
}

export function StatusBar() {
  return (
    <footer className="status-bar">
      <div className="status-bar__start">
        <VaultItem />
        <DebugReportItem />
      </div>
      <div className="status-bar__end">
        <WebsiteItem />
        <UpdatesItem />
        <VersionsItem />
      </div>
    </footer>
  );
}

type UpdatesOn = Extract<UpdatesStatus, { _tag: "On" }>;

const PROBLEM_STEP: Record<UpdatesProblem, ReturnType<typeof updatesNextStep>> = {
  "check-failed": "check",
  "download-failed": "download",
  "install-failed": "install",
};

function UpdatesItem() {
  const t = useT();
  const tipId = useId();
  const status = AsyncResult.getOrElse(useAtomValue(updatesStatusAtom), () => null);
  const today = useToday();
  const [tipDismissed, setTipDismissed] = useState(false);
  if (status === null || status._tag === "Off") return null;

  const step = updatesNextStep(status);
  const problem =
    status.problem !== null && PROBLEM_STEP[status.problem] === step ? status.problem : null;
  const running = t.updates.running(t.updates.version(status.currentVersion));
  const checked =
    status.checkedAt === null
      ? t.updates.everyHour
      : t.updates.checked(new Date(status.checkedAt), dayOf(new Date(status.checkedAt)) === today);

  const act = () => {
    const updates = desktopUpdates();
    if (updates === undefined || step === "wait") return;
    const run = { check: updates.check, download: updates.download, install: updates.install }[
      step
    ];
    run().catch(() => undefined);
  };

  const { look, content, tip, detail } = updatesView(t, status, problem);
  return (
    <span
      className="status-tipped"
      onMouseLeave={() => setTipDismissed(false)}
      onBlur={() => setTipDismissed(false)}
    >
      <button
        type="button"
        className={`status-bar__item status-bar__item--${look}`}
        aria-describedby={tipId}
        aria-disabled={step === "wait" ? true : undefined}
        aria-label={look === "rest" ? t.updates.check : undefined}
        onClick={act}
        onKeyDown={(event) => {
          if (event.key === "Escape") setTipDismissed(true);
        }}
      >
        {content}
      </button>
      <span className="sr-only" role="status">
        {look === "next" || look === "go" || look === "problem" ? tip : null}
      </span>
      <span
        id={tipId}
        role="tooltip"
        className={tipDismissed ? "status-tip status-tip--dismissed" : "status-tip"}
      >
        <strong className="status-tip__title">{tip}</strong>
        <span>
          {detail === "restart" ? t.updates.restartHint : null}
          {detail === "running" ? running : null}
          {detail === "checked" ? `${running} ${checked}` : null}
        </span>
      </span>
    </span>
  );
}

type UpdatesView = {
  readonly look: "rest" | "busy" | "next" | "go" | "problem";
  readonly content: ReactNode;
  readonly tip: string;
  readonly detail: "restart" | "running" | "checked";
};

function updatesView(t: Messages, status: UpdatesOn, problem: UpdatesProblem | null): UpdatesView {
  const busy = busyView(t, status);
  if (busy !== null) return busy;
  if (problem !== null) return problemView(t, problem);
  return stepView(t, status);
}

function nextLabelOf(t: Messages, status: UpdatesOn) {
  const next = status.availableVersion ?? status.downloadedVersion;
  return next === null ? "" : t.updates.version(next);
}

function busyView(t: Messages, status: UpdatesOn): UpdatesView | null {
  if (status.activity === "checking") {
    return {
      look: "busy",
      tip: t.updates.checkingLong,
      detail: "running",
      content: (
        <>
          <RefreshCw className="status-bar__icon status-bar__icon--spin" aria-hidden="true" />
          <span>{t.updates.checking}</span>
        </>
      ),
    };
  }
  if (status.activity === "downloading") {
    const percent = Math.floor(status.downloadPercent ?? 0);
    return {
      look: "busy",
      tip: t.updates.downloading(nextLabelOf(t, status), percent),
      detail: "running",
      content: (
        <>
          <ProgressRing percent={percent} />
          <span>{t.updates.percent(percent)}</span>
        </>
      ),
    };
  }
  return null;
}

function problemView(t: Messages, problem: UpdatesProblem): UpdatesView {
  return {
    look: "problem",
    tip: t.updates.problems[problem],
    detail: "checked",
    content: (
      <span className="status-bar__problem">
        <TriangleAlert className="status-bar__icon" aria-hidden="true" />
        {t.updates.problemsShort[problem]}
      </span>
    ),
  };
}

function stepView(t: Messages, status: UpdatesOn): UpdatesView {
  const step = updatesNextStep(status);
  const nextLabel = nextLabelOf(t, status);
  if (step === "download") {
    return {
      look: "next",
      tip: t.updates.available(nextLabel),
      detail: "checked",
      content: (
        <>
          <Download className="status-bar__icon" aria-hidden="true" />
          <span>{t.updates.update}</span>
        </>
      ),
    };
  }
  if (step === "install") {
    return {
      look: "go",
      tip: t.updates.downloaded(nextLabel),
      detail: "restart",
      content: (
        <>
          <RotateCw className="status-bar__icon" aria-hidden="true" />
          <span>{t.updates.restart}</span>
        </>
      ),
    };
  }
  return {
    look: "rest",
    tip: status.checkedAt === null ? t.updates.notChecked : t.updates.upToDate,
    detail: "checked",
    content: <RefreshCw className="status-bar__icon" aria-hidden="true" />,
  };
}

function ProgressRing({ percent }: { readonly percent: number }) {
  const circumference = 2 * Math.PI * 6;
  return (
    <svg className="status-bar__icon status-ring" viewBox="0 0 16 16" aria-hidden="true">
      <circle className="status-ring__track" cx="8" cy="8" r="6" />
      <circle
        className="status-ring__fill"
        cx="8"
        cy="8"
        r="6"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - percent / 100)}
      />
    </svg>
  );
}

function VaultItem() {
  const t = useT();
  const panelId = useId();
  const within = usePlaceWithin();
  const [shown, setShown] = useState(false);
  const settings = AsyncResult.getOrElse(useAtomValue(settingsAtom), () => null);
  const open = settings?.settings.vaultFolder ?? null;
  if (settings === null || open === null) return null;
  const home = parentOf(settings.suggestedVaultFolder);
  const hide = () => document.getElementById(panelId)?.hidePopover();
  return (
    <>
      <button
        type="button"
        className="status-bar__item status-bar__vault"
        popoverTarget={panelId}
        title={t.vaults.switcherTitle}
      >
        <FolderClosed className="status-bar__icon" aria-hidden="true" />
        <strong className="status-bar__vault-name">{lastName(open)}</strong>
        <span className="status-bar__vault-place">· {within(open, home)}</span>
        <ChevronUp className="status-bar__icon" aria-hidden="true" />
      </button>
      <div
        id={panelId}
        popover="auto"
        className="status-panel status-panel--start"
        onToggle={(event) => setShown(event.newState === "open")}
      >
        <Panel title={t.vaults.title} initial="accent">
          <div className="panel__body">
            {shown ? <VaultChooser compact hint={t.vaults.savesFirst} onLeave={hide} /> : null}
          </div>
        </Panel>
      </div>
    </>
  );
}

function VersionsItem() {
  const t = useT();
  const panelId = useId();
  const result = useAtomValue(versionsStatusAtom);
  const status = AsyncResult.getOrElse(result, () => null);
  const today = useToday();
  if (status === null) return null;
  const problem = status._tag === "On" ? status.problem : null;
  return (
    <>
      <button
        type="button"
        className="status-bar__item"
        popoverTarget={panelId}
        title={t.versions.title}
      >
        <GitCommitHorizontal className="status-bar__icon" aria-hidden="true" />
        <span>{label(t, status, today)}</span>
        {status._tag === "On" && status.unsaved ? (
          <span className="status-bar__unsaved" title={t.versions.unsaved}>
            <span className="sr-only">{t.versions.unsaved}</span>
          </span>
        ) : null}
        {problem === null ? null : (
          <span className="status-bar__problem">
            <TriangleAlert className="status-bar__icon" aria-hidden="true" />
            {t.versions.problemsShort[problem]}
          </span>
        )}
      </button>
      <div id={panelId} popover="auto" className="status-panel">
        <Panel title={t.versions.title} initial="accent">
          {status._tag === "Off" ? (
            <div className="panel__body">
              <p className="status-panel__off">{t.versions.offReasons[status.reason]}</p>
            </div>
          ) : (
            <VersionsDetails status={status} today={today} />
          )}
        </Panel>
      </div>
    </>
  );
}

function label(t: Messages, status: VersionsStatus, today: string) {
  if (status._tag === "Off") return t.versions.off;
  if (status.activity === "saving") return t.versions.saving;
  if (status.activity === "syncing") return t.versions.syncing;
  if (status.savedAt === null) return t.versions.notSavedYet;
  const at = new Date(status.savedAt);
  return t.versions.saved(at, dayOf(at) === today);
}

function VersionsDetails({ status, today }: { readonly status: On; readonly today: string }) {
  const t = useT();
  const synced = status.syncedAt === null ? null : new Date(status.syncedAt);
  const openBackup = useOpenBackup();
  return (
    <>
      <div className="panel__body">
        <VersionsProblem status={status} className="status-panel__problem" />
        <dl className="facts">
          <dt>{t.versions.changes}</dt>
          <dd>{status.unsaved ? t.versions.pending : t.versions.allSaved}</dd>
          <dt>{t.versions.remote}</dt>
          {status.remoteUrl === null ? (
            <dd className="status-panel__none">
              {t.versions.noRemote}{" "}
              <button type="button" className="link-button" onClick={() => openBackup("github")}>
                {t.backup.backUpToGitHub}
              </button>
            </dd>
          ) : (
            <dd className="status-panel__remote">{remotePlace(status.remoteUrl).label}</dd>
          )}
          {status.remoteUrl === null ? null : (
            <>
              <dt>{t.versions.sync}</dt>
              <dd>
                {synced === null
                  ? t.versions.notSynced
                  : t.versions.synced(synced, dayOf(synced) === today)}
                {status.unpushed > 0 ? <> {t.versions.unpushed(status.unpushed)}</> : null}
              </dd>
            </>
          )}
        </dl>
      </div>
      <div className="panel__body">
        <EndDayForm activity={status.activity} />
      </div>
    </>
  );
}

function EndDayForm({ activity }: { readonly activity: On["activity"] }) {
  const t = useT();
  const inputId = useId();
  const hintId = useId();
  const endDay = useAtomSet(endDayAtom, { mode: "promiseExit" });
  const [summary, setSummary] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "failed">("idle");
  const busy = state === "sending" || activity !== "idle";

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setState("sending");
    const exit = await endDay({ payload: { summary } });
    if (Exit.isSuccess(exit)) {
      setSummary("");
      setState("done");
    } else {
      setState("failed");
    }
  };

  return (
    <form className="status-panel__form" onSubmit={(event) => void submit(event)}>
      <label className="field__label" htmlFor={inputId}>
        {t.versions.summary}
      </label>
      <input
        id={inputId}
        className="input"
        value={summary}
        required
        aria-describedby={hintId}
        placeholder={t.versions.summaryPlaceholder}
        onChange={(event) => {
          setSummary(event.target.value);
          if (state === "done" || state === "failed") setState("idle");
        }}
      />
      <p className="field__hint" id={hintId}>
        {t.versions.endDayHint}
      </p>
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={busy}>
          {t.versions.endDay}
        </button>
        <span className="status-panel__result" role="status">
          <EndDayResult state={state} activity={activity} />
        </span>
      </div>
      {state === "failed" ? (
        <p className="field__error" role="alert">
          <TriangleAlert className="status-bar__icon" aria-hidden="true" />
          {t.errors.unexpected}
        </p>
      ) : null}
    </form>
  );
}

function EndDayResult({
  state,
  activity,
}: {
  readonly state: "idle" | "sending" | "done" | "failed";
  readonly activity: On["activity"];
}) {
  const t = useT();
  if (state === "sending" || activity !== "idle") {
    return activity === "syncing" ? t.versions.syncing : t.versions.saving;
  }
  if (state === "done") {
    return (
      <>
        <Check className="status-panel__done" aria-hidden="true" />
        {t.versions.dayEnded}
      </>
    );
  }
  return null;
}
