import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  type CreationProblem,
  type CreationStep,
  type GitHubStatus,
  postSlug,
  SITE_DESIGNS,
  type SiteDesign,
  type WebsiteCreation,
} from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Check, ExternalLink, Info } from "lucide-react";
import { type SubmitEvent, useEffect, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { cancelGitHubAtom, disconnectGitHubAtom, gitHubStatusAtom } from "../state/github.ts";
import { settingsAtom } from "../state/vault.ts";
import { CREATION_KEYS, createWebsiteAtom, websiteCreationAtom } from "../state/website.ts";
import { ConnectStep, SheetFoot } from "./Backup.tsx";
import { Flourish } from "./ui.tsx";
import { CopyDetails } from "./WebsiteStatus.tsx";

const STEPS = ["copying", "turning-on", "building", "online"] as const;

const CREATION_POLL_MS = 1500;

const AGAIN: ReadonlySet<CreationProblem> = new Set([
  "name-taken",
  "no-template",
  "not-connected",
  "offline",
]);

const stepState = (index: number, at: number, online: boolean) => {
  if (index < at || online) return "done";
  return index === at ? "now" : "todo";
};

function CreationSteps({ now }: { readonly now: CreationStep | "online" }) {
  const t = useT();
  const at = STEPS.indexOf(now);
  return (
    <ol className="website-steps" aria-live="polite">
      {STEPS.map((step, index) => {
        const state = stepState(index, at, now === "online");
        return (
          <li key={step} className={`website-steps__step website-steps__step--${state}`}>
            {state === "done" ? (
              <Check className="website-steps__check" aria-hidden="true" />
            ) : (
              <span className="website-steps__dot" aria-hidden="true" />
            )}
            {t.website.createSteps[step]}
            {step === "building" && state === "now" ? (
              <span className="website-steps__hint"> {t.website.aboutAMinute}</span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function PublicNote() {
  const t = useT();
  return (
    <div className="notice notice--info">
      <Info className="notice__icon" aria-hidden="true" />
      <div>
        <p>{t.website.publicNote}</p>
      </div>
    </div>
  );
}

function DesignChoice({
  value,
  onChange,
}: {
  readonly value: SiteDesign;
  readonly onChange: (design: SiteDesign) => void;
}) {
  const t = useT();
  const name = useId();
  return (
    <fieldset className="start-choices">
      <legend className="field__label">{t.website.designLabel}</legend>
      {SITE_DESIGNS.map((design) => (
        <label key={design} className="choice start-choice">
          <input
            type="radio"
            name={name}
            value={design}
            checked={design === value}
            onChange={() => onChange(design)}
          />
          <span className="start-choice__text">
            <span className="start-choice__label">{t.website.designs[design].name}</span>
            <span className="start-choice__hint">{t.website.designs[design].text}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function NotCreatedNotice({
  creation,
}: {
  readonly creation: Extract<WebsiteCreation, { _tag: "NotCreated" }>;
}) {
  const t = useT();
  return (
    <div className="notice notice--warning" role="alert">
      <Info className="notice__icon" aria-hidden="true" />
      <div>
        <p>{t.website.notCreated[creation.problem]}</p>
        {creation.detail === "" ? null : <CopyDetails detail={creation.detail} />}
      </div>
    </div>
  );
}

function Progress({
  creation,
  onAgain,
  onClose,
}: {
  readonly creation: Exclude<WebsiteCreation, { _tag: "Idle" }>;
  readonly onAgain: () => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  if (creation._tag === "Creating") {
    return (
      <>
        <CreatingNow creation={creation} />
        <SheetFoot>
          <button type="button" className="button button--primary" disabled>
            {t.website.creating}
          </button>
          <button type="button" className="button button--quiet sheet__cancel" onClick={onClose}>
            {t.website.closeKeepGoing}
          </button>
        </SheetFoot>
      </>
    );
  }
  if (creation._tag === "Created") {
    return (
      <>
        <CreationSteps now="online" />
        <p>{t.website.created(creation.name)}</p>
        <SheetFoot>
          <a
            className="button button--primary"
            href={creation.url}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="button__icon" aria-hidden="true" />
            {t.website.openWebsite}
          </a>
          <button type="button" className="button button--quiet sheet__cancel" onClick={onClose}>
            {t.website.done}
          </button>
        </SheetFoot>
      </>
    );
  }
  return (
    <>
      <NotCreatedNotice creation={creation} />
      <SheetFoot>
        {AGAIN.has(creation.problem) ? (
          <button type="button" className="button button--primary" onClick={onAgain}>
            {t.website.tryAgain}
          </button>
        ) : null}
        <button type="button" className="button button--quiet sheet__cancel" onClick={onClose}>
          {t.website.done}
        </button>
      </SheetFoot>
    </>
  );
}

function NameStep({
  login,
  onStart,
  onCancel,
}: {
  readonly login: string;
  readonly onStart: () => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const nameId = useId();
  const disconnect = useAtomSet(disconnectGitHubAtom);
  const create = useAtomSet(createWebsiteAtom);
  const [name, setName] = useState("");
  const [design, setDesign] = useState<SiteDesign>("anbefaling");
  const typed = name.trim();
  const address = `${login.toLowerCase()}.github.io/${postSlug(typed)}`;

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (typed === "") return;
    create({ payload: { name: typed, design }, reactivityKeys: CREATION_KEYS });
    onStart();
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
      <div className="field">
        <label className="field__label" htmlFor={nameId}>
          {t.website.nameLabel}
        </label>
        <input
          id={nameId}
          className="input"
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
        {typed === "" ? null : <p className="field__hint">{t.website.addressWillBe(address)}</p>}
      </div>
      <DesignChoice value={design} onChange={setDesign} />
      <PublicNote />
      <SheetFoot>
        <button type="submit" className="button button--primary" disabled={typed === ""}>
          {t.website.createButton}
        </button>
        <button type="button" className="button button--quiet sheet__cancel" onClick={onCancel}>
          {t.backup.cancel}
        </button>
      </SheetFoot>
    </form>
  );
}

function SheetStep({
  github,
  creation,
  act,
}: {
  readonly github: GitHubStatus | null;
  readonly creation: WebsiteCreation;
  readonly act: { readonly onUseFolder: () => void; readonly close: () => void };
}) {
  const t = useT();
  const [started, setStarted] = useState(creation._tag === "Creating");
  if (creation._tag !== "Idle" && (started || creation._tag === "Creating")) {
    return <Progress creation={creation} onAgain={() => setStarted(false)} onClose={act.close} />;
  }
  if (github === null) return <p className="status">{t.common.loading}</p>;
  if (github._tag === "Connected") {
    return <NameStep login={github.login} onStart={() => setStarted(true)} onCancel={act.close} />;
  }
  return (
    <ConnectStep
      status={github}
      intro={t.website.createIntro}
      codeIntro={t.website.codeIntro}
      onUseRemote={act.onUseFolder}
      onCancel={act.close}
    />
  );
}

export function useWebsiteCreation(): WebsiteCreation {
  const creation = AsyncResult.getOrElse(
    useAtomValue(websiteCreationAtom),
    (): WebsiteCreation => ({ _tag: "Idle" }),
  );
  const refreshSettings = useAtomRefresh(settingsAtom);
  const refreshCreation = useAtomRefresh(websiteCreationAtom);
  const creating = creation._tag === "Creating";
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a timer that asks the server how far the creation has come while it runs
  useEffect(() => {
    if (!creating) return undefined;
    const timer = window.setInterval(refreshCreation, CREATION_POLL_MS);
    return () => window.clearInterval(timer);
  }, [creating, refreshCreation]);
  const ended = creation._tag === "Created" || creation._tag === "NotCreated";
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the server writes the new website into Settings when its creation ends; the settings query reloads then
  useEffect(() => {
    if (ended) refreshSettings();
  }, [ended, refreshSettings]);
  return creation;
}

export function CreatingNow({
  creation,
}: {
  readonly creation: Extract<WebsiteCreation, { _tag: "Creating" }>;
}) {
  const t = useT();
  return (
    <>
      <p className="field__hint">{t.website.creatingAt(creation.url)}</p>
      <CreationSteps now={creation.step} />
    </>
  );
}

export function WebsiteCreateSheet({
  creation,
  onUseFolder,
  onClose,
}: {
  readonly creation: WebsiteCreation;
  readonly onUseFolder: () => void;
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
  const step = github?._tag === "Connected" || creation._tag !== "Idle" ? 2 : 1;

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
      <div className="panel" data-initial="accent">
        <div className="panel__head">
          <h2 className="panel__title" id={titleId}>
            {t.website.createTitle}
          </h2>
          <span className="panel__meta">{t.backup.step(step, 2)}</span>
        </div>
        <div className="panel__rule" aria-hidden="true">
          <Flourish />
        </div>
        <div className="panel__body sheet__body">
          <SheetStep github={github} creation={creation} act={{ onUseFolder, close }} />
        </div>
      </div>
    </dialog>
  );
}
