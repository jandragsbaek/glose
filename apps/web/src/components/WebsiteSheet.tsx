import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  type GitHubStatus,
  type WebsiteOnGitHub,
  WebsiteUnavailableReason,
} from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Check } from "lucide-react";
import { type SubmitEvent, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { cancelGitHubAtom, disconnectGitHubAtom, gitHubStatusAtom } from "../state/github.ts";
import { KEYS } from "../state/vault.ts";
import { chooseWebsiteAtom, websiteSitesAtom } from "../state/website.ts";
import { ConnectStep, SheetFoot } from "./Backup.tsx";
import { Flourish, Notice } from "./ui.tsx";

const isReason = Schema.is(WebsiteUnavailableReason);

export const websiteFailureOf = (exit: Exit.Exit<unknown, unknown>): WebsiteUnavailableReason => {
  if (Exit.isSuccess(exit)) return "failed";
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isNone(error)) return "failed";
  const value: unknown = error.value;
  return typeof value === "object" &&
    value !== null &&
    "_tag" in value &&
    value._tag === "WebsiteUnavailable" &&
    "reason" in value &&
    isReason(value.reason)
    ? value.reason
    : "failed";
};

function SiteList({
  sites,
  chosen,
  onChange,
}: {
  readonly sites: ReadonlyArray<WebsiteOnGitHub>;
  readonly chosen: string | null;
  readonly onChange: (repository: string) => void;
}) {
  const t = useT();
  const name = useId();
  return (
    <fieldset className="repo-list">
      <legend className="sr-only">{t.website.sheetTitle}</legend>
      <div className="repo-list__rows">
        {sites.map((site) => (
          <label key={site.repository} className="repo">
            <input
              type="radio"
              name={name}
              value={site.repository}
              checked={site.repository === chosen}
              autoFocus={site.repository === chosen}
              onChange={() => onChange(site.repository)}
            />
            <span className="repo__main">
              <span className="repo__name">{site.name}</span>
              <span className="repo__meta">
                {site.url.replace(/^https:\/\//u, "")} · {site.repository}
              </span>
            </span>
            <span className="repo__side">
              <span className="repo__vault">
                <Check className="repo__vault-icon" aria-hidden="true" />
                {t.website.ready}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SiteListing({
  login,
  chosen,
  onChange,
}: {
  readonly login: string;
  readonly chosen: string | null;
  readonly onChange: (repository: string) => void;
}) {
  const t = useT();
  const listing = useAtomValue(websiteSitesAtom(login));
  const retry = useAtomRefresh(websiteSitesAtom(login));
  if (AsyncResult.isInitial(listing) || (listing.waiting && !AsyncResult.isSuccess(listing))) {
    return (
      <p className="live" role="status">
        {t.common.loading}
      </p>
    );
  }
  if (AsyncResult.isSuccess(listing)) {
    return listing.value.length === 0 ? (
      <p className="empty">{t.website.none}</p>
    ) : (
      <SiteList sites={listing.value} chosen={chosen} onChange={onChange} />
    );
  }
  return (
    <Notice tone="warning">
      <p>{t.website.listFailed}</p>
      <button type="button" className="button" onClick={retry}>
        {t.common.retry}
      </button>
    </Notice>
  );
}

function SiteStep({
  login,
  onDone,
  onCancel,
}: {
  readonly login: string;
  readonly onDone: () => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  const sites = AsyncResult.getOrElse(useAtomValue(websiteSitesAtom(login)), () => []);
  const disconnect = useAtomSet(disconnectGitHubAtom);
  const choose = useAtomSet(chooseWebsiteAtom, { mode: "promiseExit" });
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WebsiteUnavailableReason | null>(null);
  const picked = sites.find((site) => site.repository === chosen) ?? sites[0] ?? null;

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (picked === null) return;
    setBusy(true);
    setProblem(null);
    const exit = await choose({
      payload: { repository: picked.repository },
      reactivityKeys: KEYS.settings,
    });
    setBusy(false);
    if (Exit.isSuccess(exit)) onDone();
    else setProblem(websiteFailureOf(exit));
  };

  return (
    <form className="sheet__form" onSubmit={(event) => void submit(event)}>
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
      <p className="field__hint">{t.website.choose}</p>
      <SiteListing login={login} chosen={picked?.repository ?? null} onChange={setChosen} />
      {problem === null ? null : (
        <Notice tone="warning">
          <p>{t.website.chooseFailed[problem]}</p>
        </Notice>
      )}
      <SheetFoot>
        <button type="submit" className="button button--primary" disabled={picked === null || busy}>
          {picked === null ? t.website.use(t.website.name) : t.website.use(picked.name)}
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
  act,
}: {
  readonly github: GitHubStatus | null;
  readonly act: {
    readonly onDone: () => void;
    readonly onUseFolder: () => void;
    readonly close: () => void;
  };
}) {
  const t = useT();
  if (github === null) return <p className="status">{t.common.loading}</p>;
  if (github._tag === "Connected") {
    return <SiteStep login={github.login} onDone={act.onDone} onCancel={act.close} />;
  }
  return (
    <ConnectStep
      status={github}
      intro={t.website.intro}
      codeIntro={t.website.codeIntro}
      onUseRemote={act.onUseFolder}
      onCancel={act.close}
    />
  );
}

const stepOf = (github: GitHubStatus | null) => (github?._tag === "Connected" ? 2 : 1);

export function WebsiteSheet({
  onDone,
  onUseFolder,
  onClose,
}: {
  readonly onDone: () => void;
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
            {t.website.sheetTitle}
          </h2>
          <span className="panel__meta">{t.backup.step(stepOf(github), 2)}</span>
        </div>
        <div className="panel__rule" aria-hidden="true">
          <Flourish />
        </div>
        <div className="panel__body sheet__body">
          <SheetStep github={github} act={{ onDone, onUseFolder, close }} />
        </div>
      </div>
    </dialog>
  );
}
