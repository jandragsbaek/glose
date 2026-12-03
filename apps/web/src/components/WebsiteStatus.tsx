import { useAtomSet, useAtomValue } from "@effect/atom-react";
import type { WebsiteStatus } from "@glose/contracts";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Check, Copy, ExternalLink, Globe, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { publishWritingAtom, WRITING_KEYS } from "../state/writing.ts";
import { websiteStatusAtom } from "../state/website.ts";
import { Panel } from "./ui.tsx";

type Shown = Exclude<WebsiteStatus, { readonly _tag: "Idle" }>;

export function useWebsiteStatus(): Shown | null {
  const status = AsyncResult.getOrElse(useAtomValue(websiteStatusAtom), () => null);
  return status === null || status._tag === "Idle" ? null : status;
}

const STEPS = ["sent", "building", "online"] as const;

const stepState = (index: number, now: number) => {
  if (index < now) return "done";
  return index === now ? "now" : "todo";
};

function Steps({ status }: { readonly status: Shown }) {
  const t = useT();
  const now = status._tag === "Online" ? 3 : 1;
  const label = {
    sent: t.website.stepSent,
    building: t.website.stepBuilding,
    online: t.website.stepOnline,
  };
  return (
    <ol className="website-steps">
      {STEPS.map((step, index) => {
        const state = stepState(index, now);
        return (
          <li key={step} className={`website-steps__step website-steps__step--${state}`}>
            {state === "done" ? (
              <Check className="website-steps__check" aria-hidden="true" />
            ) : (
              <span className="website-steps__dot" aria-hidden="true" />
            )}
            {label[step]}
            {step === "building" && state === "now" ? (
              <span className="website-steps__hint"> {t.website.aboutAMinute}</span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function CopyDetails({ detail }: { readonly detail: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="link-button website-status__copy"
      onClick={() => {
        void navigator.clipboard.writeText(detail).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      {copied ? (
        <Check className="button__icon" aria-hidden="true" />
      ) : (
        <Copy className="button__icon" aria-hidden="true" />
      )}
      {copied ? t.website.copied : t.website.copyDetails}
    </button>
  );
}

function NotOnline({ status }: { readonly status: Extract<Shown, { _tag: "NotOnline" }> }) {
  const t = useT();
  const publish = useAtomSet(publishWritingAtom, { mode: "promiseExit" });
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    const exit = await publish({
      payload: { id: status.id, replace: false },
      reactivityKeys: WRITING_KEYS.list,
    });
    if (Exit.isFailure(exit)) setBusy(false);
  };
  return (
    <div className="website-status__problem">
      <p className="website-status__problem-text">
        <TriangleAlert className="website-status__warn" aria-hidden="true" />
        <span>
          <strong>
            {status.reason === "build-failed" ? t.website.buildFailed : t.website.timedOut}
          </strong>{" "}
          {t.website.stillSafe}
        </span>
      </p>
      <p className="button-row">
        <button
          type="button"
          className="button button--primary"
          disabled={busy}
          onClick={() => void retry()}
        >
          {t.website.tryAgain}
        </button>
        <CopyDetails detail={`${status.title}\n${status.url}\n${status.detail}`} />
      </p>
    </div>
  );
}

function Details({ status }: { readonly status: Shown }) {
  const t = useT();
  return (
    <div className="panel__body">
      <dl className="facts">
        <dt>{t.website.post}</dt>
        <dd>{status.title}</dd>
        {status._tag === "NotOnline" ? null : (
          <>
            <dt>{t.website.now}</dt>
            <dd>
              <Steps status={status} />
            </dd>
          </>
        )}
        <dt>{t.website.address}</dt>
        <dd className="website-status__address">
          {status._tag === "Online" ? (
            <a href={status.url} target="_blank" rel="noreferrer">
              {status.url.replace(/^https:\/\//u, "")}
            </a>
          ) : (
            status.url.replace(/^https:\/\//u, "")
          )}
        </dd>
      </dl>
      {status._tag === "Building" ? <p className="field__hint">{t.website.keepWriting}</p> : null}
      {status._tag === "Online" ? (
        <p className="button-row">
          <a className="button" href={status.url} target="_blank" rel="noreferrer">
            <ExternalLink className="button__icon" aria-hidden="true" />
            {t.website.openOnWebsite}
          </a>
        </p>
      ) : null}
      {status._tag === "NotOnline" ? <NotOnline status={status} /> : null}
    </div>
  );
}

function ItemLabel({ status }: { readonly status: Shown }) {
  const t = useT();
  if (status._tag === "Building") {
    return (
      <>
        <Globe className="status-bar__icon" aria-hidden="true" />
        <span>{t.website.building(status.site)}</span>
        <span className="website-status__dot" aria-hidden="true" />
      </>
    );
  }
  if (status._tag === "Online") {
    return (
      <>
        <Globe className="status-bar__icon" aria-hidden="true" />
        <span>{t.website.online(status.site, new Date(status.onlineAt))}</span>
        <Check className="status-bar__icon website-status__done" aria-hidden="true" />
      </>
    );
  }
  return (
    <span className="status-bar__problem">
      <TriangleAlert className="status-bar__icon" aria-hidden="true" />
      {t.website.notBuilt(status.site)}
    </span>
  );
}

export function WebsiteItem() {
  const t = useT();
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const status = useWebsiteStatus();
  const failedAt = status?._tag === "NotOnline" ? status.sentAt : null;
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- opens the DOM popover when a build fails, so a failure is never only a small item in the status bar
  useEffect(() => {
    if (failedAt !== null && panel.current?.matches(":popover-open") === false) {
      panel.current.showPopover();
    }
  }, [failedAt]);
  if (status === null) return null;
  return (
    <>
      <button
        type="button"
        className="status-bar__item"
        popoverTarget={panelId}
        title={t.website.statusTitle}
      >
        <ItemLabel status={status} />
      </button>
      <div id={panelId} ref={panel} popover="auto" className="status-panel">
        <Panel
          title={t.website.panelTitle}
          initial={status._tag === "NotOnline" ? "rubric" : "accent"}
        >
          <Details status={status} />
        </Panel>
      </div>
    </>
  );
}
