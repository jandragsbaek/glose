import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  domainOf,
  type OwnAddress,
  type WebsiteOnGitHub,
  type WebsiteUnavailableReason,
} from "@glose/contracts";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Clock, ExternalLink, Lock } from "lucide-react";
import { type SubmitEvent, useEffect, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import {
  ADDRESS_KEYS,
  removeAddressAtom,
  setAddressAtom,
  websiteAddressAtom,
} from "../state/website.ts";
import { Notice, Panel } from "./ui.tsx";
import { websiteFailureOf } from "./WebsiteSheet.tsx";
import { CopyDetails } from "./WebsiteStatus.tsx";

const RECHECK_MS = 60_000;

function AddressForm({
  repository,
  onProblem,
}: {
  readonly repository: string;
  readonly onProblem: (reason: WebsiteUnavailableReason | null) => void;
}) {
  const t = useT();
  const fieldId = useId();
  const hintId = useId();
  const set = useAtomSet(setAddressAtom, { mode: "promiseExit" });
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const domain = domainOf(typed);
    setInvalid(domain === null);
    if (domain === null) return;
    setBusy(true);
    onProblem(null);
    const exit = await set({ payload: { repository, domain }, reactivityKeys: ADDRESS_KEYS });
    setBusy(false);
    if (!Exit.isSuccess(exit)) onProblem(websiteFailureOf(exit));
  };

  return (
    <form className="field" onSubmit={(event) => void submit(event)}>
      <p className="field__hint" id={hintId}>
        {t.website.ownHint}
      </p>
      <label className="field__label" htmlFor={fieldId}>
        {t.website.ownLabel}
      </label>
      <input
        id={fieldId}
        className="input"
        value={typed}
        placeholder={t.website.ownPlaceholder}
        aria-describedby={hintId}
        aria-invalid={invalid}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setTyped(event.target.value)}
      />
      {invalid ? <p className="field__error">{t.website.ownInvalid}</p> : null}
      <p className="button-row">
        <button type="submit" className="button" disabled={busy || typed.trim() === ""}>
          {t.website.ownUse}
        </button>
      </p>
    </form>
  );
}

function AddressNow({
  address,
  website,
  onProblem,
}: {
  readonly address: OwnAddress;
  readonly website: WebsiteOnGitHub;
  readonly onProblem: (reason: WebsiteUnavailableReason | null) => void;
}) {
  const t = useT();
  const remove = useAtomSet(removeAddressAtom, { mode: "promiseExit" });
  const removeIt = async () => {
    onProblem(null);
    const exit = await remove({
      payload: { repository: website.repository },
      reactivityKeys: ADDRESS_KEYS,
    });
    if (!Exit.isSuccess(exit)) onProblem(websiteFailureOf(exit));
  };
  const removeButton = (
    <button type="button" className="link-button" onClick={() => void removeIt()}>
      {t.website.ownRemove}
    </button>
  );

  if (address._tag === "None") {
    return <AddressForm repository={website.repository} onProblem={onProblem} />;
  }
  if (address._tag === "Waiting") {
    return (
      <>
        <p className="own-address__line">
          <Clock className="own-address__icon" aria-hidden="true" />
          <span>{t.website.ownWaiting(address.domain)}</span>
        </p>
        <p className="field__hint">
          {t.website.ownWaitingHint(website.url.replace(/^https:\/\//u, ""))}
        </p>
        <p className="button-row">
          <CopyDetails detail={address.detail} label={t.website.ownCopy} />
          {removeButton}
        </p>
      </>
    );
  }
  return (
    <>
      <p className="own-address__line">
        <Lock className="own-address__icon own-address__icon--done" aria-hidden="true" />
        <span>{t.website.ownSecure(address.domain)}</span>
      </p>
      <p className="button-row">
        <a className="button" href={address.url} target="_blank" rel="noreferrer">
          <ExternalLink className="button__icon" aria-hidden="true" />
          {t.website.openWebsite}
        </a>
        {removeButton}
      </p>
    </>
  );
}

function AddressResult({
  result,
  website,
  retry,
  onProblem,
}: {
  readonly result: AsyncResult.AsyncResult<OwnAddress, unknown>;
  readonly website: WebsiteOnGitHub;
  readonly retry: () => void;
  readonly onProblem: (reason: WebsiteUnavailableReason | null) => void;
}) {
  const t = useT();
  if (AsyncResult.isSuccess(result)) {
    return <AddressNow address={result.value} website={website} onProblem={onProblem} />;
  }
  if (AsyncResult.isFailure(result)) {
    return (
      <Notice tone="warning">
        <p>{t.website.ownFailed}</p>
        <button type="button" className="button" onClick={retry}>
          {t.common.retry}
        </button>
      </Notice>
    );
  }
  return (
    <p className="live" role="status">
      {t.common.loading}
    </p>
  );
}

export function OwnAddressPanel({ website }: { readonly website: WebsiteOnGitHub }) {
  const t = useT();
  const result = useAtomValue(websiteAddressAtom(website.repository));
  const refresh = useAtomRefresh(websiteAddressAtom(website.repository));
  const [problem, setProblem] = useState<WebsiteUnavailableReason | null>(null);
  const report = (reason: WebsiteUnavailableReason | null) => {
    setProblem(reason);
    if (reason !== null) refresh();
  };
  const waiting = AsyncResult.isSuccess(result) && result.value._tag === "Waiting";
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a timer that asks GitHub again while the new address waits for its certificate
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setInterval(refresh, RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [waiting, refresh]);

  return (
    <Panel title={t.website.ownTitle} initial="rubric" level={3}>
      <div className="panel__body field">
        <AddressResult result={result} website={website} retry={refresh} onProblem={report} />
        {problem === null ? null : (
          <Notice tone="warning">
            <p>{t.website.chooseFailed[problem]}</p>
          </Notice>
        )}
      </div>
    </Panel>
  );
}
