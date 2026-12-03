import { useAtomSet, useAtomValue } from "@effect/atom-react";
import type { WebsiteOnGitHub } from "@glose/contracts";
import { useRef, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { creationLeftRunningAtom } from "../state/website.ts";
import { OwnAddressPanel } from "./OwnAddressPanel.tsx";
import { Panel } from "./ui.tsx";
import {
  CreatingNow,
  NotCreatedNotice,
  useWebsiteCreation,
  WebsiteCreateSheet,
} from "./WebsiteCreateSheet.tsx";
import { WebsiteSheet } from "./WebsiteSheet.tsx";
import { SiteFolderSheet } from "./WritingSheets.tsx";

type SiteSheet = "folder" | "website" | "create" | null;

function WebsiteFacts({ website }: { readonly website: WebsiteOnGitHub }) {
  const t = useT();
  return (
    <dl className="facts">
      <dt>{t.website.name}</dt>
      <dd>
        <strong>{website.name}</strong>
      </dd>
      <dt>{t.website.address}</dt>
      <dd>
        <a href={website.url} target="_blank" rel="noreferrer">
          {website.url.replace(/^https:\/\//u, "")}
        </a>
      </dd>
      <dt>{t.website.keptOn}</dt>
      <dd>{t.website.keptOnGitHub(website.repository)}</dd>
    </dl>
  );
}

function SiteNow({
  folder,
  website,
  open,
}: {
  readonly folder: string | null;
  readonly website: WebsiteOnGitHub | null;
  readonly open: (sheet: Exclude<SiteSheet, null>) => void;
}) {
  const t = useT();
  if (website !== null) {
    return (
      <>
        <WebsiteFacts website={website} />
        <p className="field__hint">{t.website.hint}</p>
        <p className="button-row">
          <button type="button" className="button" onClick={() => open("website")}>
            {t.website.change}
          </button>
          <button type="button" className="link-button" onClick={() => open("folder")}>
            {t.website.useFolder}
          </button>
        </p>
      </>
    );
  }
  if (folder !== null) {
    return (
      <>
        <code className="call settings-window__path">{folder}</code>
        <p className="field__hint">{t.settings.siteHint}</p>
        <p className="button-row">
          <button type="button" className="button" onClick={() => open("folder")}>
            {t.writing.chooseSite}
          </button>
          <button type="button" className="link-button" onClick={() => open("website")}>
            {t.website.useGitHub}
          </button>
        </p>
      </>
    );
  }
  return (
    <>
      <p className="empty">{t.settings.siteNotChosen}</p>
      <p className="field__hint">{t.website.notChosenHint}</p>
      <p className="button-row">
        <button type="button" className="button button--primary" onClick={() => open("create")}>
          {t.website.create}
        </button>
        <button type="button" className="button" onClick={() => open("website")}>
          {t.website.useExisting}
        </button>
      </p>
      <p>
        <button type="button" className="link-button" onClick={() => open("folder")}>
          {t.website.useFolder}
        </button>
      </p>
    </>
  );
}

export function SitePanel({
  folder,
  website,
}: {
  readonly folder: string | null;
  readonly website: WebsiteOnGitHub | null;
}) {
  const t = useT();
  const [sheet, setSheet] = useState<SiteSheet>(null);
  const creation = useWebsiteCreation();
  const leftRunning = useAtomValue(creationLeftRunningAtom);
  const setLeftRunning = useAtomSet(creationLeftRunningAtom);
  const panel = useRef<HTMLDivElement>(null);
  const open = (next: Exclude<SiteSheet, null>) => {
    if (next === "create") setLeftRunning(false);
    setSheet(next);
  };
  const done = () => {
    if (sheet === "create" && creation._tag === "Creating") setLeftRunning(true);
    setSheet(null);
    requestAnimationFrame(() => panel.current?.querySelector("button")?.focus());
  };
  return (
    <>
      <Panel title={t.settings.site} initial="accent" level={3}>
        <div className="panel__body field" ref={panel}>
          {leftRunning && creation._tag === "NotCreated" ? (
            <NotCreatedNotice creation={creation} />
          ) : null}
          {sheet !== "create" && creation._tag === "Creating" ? (
            <CreatingNow creation={creation} />
          ) : null}
          {sheet !== "create" && creation._tag === "Creating" && website === null ? null : (
            <SiteNow folder={folder} website={website} open={open} />
          )}
        </div>
        {sheet === "folder" ? (
          <SiteFolderSheet initial={folder ?? ""} onDone={done} onClose={done} />
        ) : null}
        {sheet === "website" ? (
          <WebsiteSheet onDone={done} onUseFolder={() => setSheet("folder")} onClose={done} />
        ) : null}
        {sheet === "create" ? (
          <WebsiteCreateSheet
            creation={creation}
            onUseFolder={() => setSheet("folder")}
            onClose={done}
          />
        ) : null}
      </Panel>
      {website === null ? null : <OwnAddressPanel key={website.repository} website={website} />}
    </>
  );
}
