import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { Language, WebsiteOnGitHub } from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
  type LucideIcon,
  Folder,
  Globe,
  Languages,
  MessageSquareText,
  Palette,
  CloudUpload,
  Type,
  X,
} from "lucide-react";
import { type PointerEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";

import { LANGUAGES, useT } from "../i18n/I18n.tsx";
import { KEYS, setLanguageAtom, settingsAtom } from "../state/vault.ts";
import { VaultChooser } from "./Vaults.tsx";
import { AppearancePanel } from "./AppearancePanel.tsx";
import { BackupPanel } from "./Backup.tsx";
import { ChatGptConnection } from "./ChatGptConnection.tsx";
import { TextPanel } from "./TextPanel.tsx";
import { Panel } from "./ui.tsx";
import { OwnAddressPanel } from "./OwnAddressPanel.tsx";
import { WebsiteCreateSheet } from "./WebsiteCreateSheet.tsx";
import { WebsiteSheet } from "./WebsiteSheet.tsx";
import { SiteFolderSheet } from "./WritingSheets.tsx";

export const SETTINGS_SECTIONS = [
  "language",
  "appearance",
  "text",
  "vault-folder",
  "backup",
  "chatgpt",
  "site",
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SECTION_ICONS: Record<SettingsSection, LucideIcon> = {
  language: Languages,
  appearance: Palette,
  text: Type,
  "vault-folder": Folder,
  backup: CloudUpload,
  chatgpt: MessageSquareText,
  site: Globe,
};

const isSection = (value: unknown): value is SettingsSection =>
  SETTINGS_SECTIONS.some((section) => section === value);

export const validateSettingsSearch = (
  search: Record<string, unknown>,
): { readonly settings?: SettingsSection } =>
  isSection(search["settings"]) ? { settings: search["settings"] } : {};

export function useOpenSettings() {
  const navigate = useNavigate();
  return (section: SettingsSection) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, settings: section }) });
}

export function useSettingsOpen() {
  return useSearch({ strict: false, select: (search) => search.settings !== undefined });
}

export function OpenSettingsButton({
  section,
  className,
  children,
}: {
  readonly section: SettingsSection;
  readonly className: string;
  readonly children: ReactNode;
}) {
  const open = useOpenSettings();
  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      onClick={() => open(section)}
    >
      {children}
    </button>
  );
}

export function SettingsWindow() {
  const section = useSearch({ strict: false, select: (search) => search.settings });
  return section === undefined ? null : <SettingsDialog shown={section} />;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function showFromTop(leaf: HTMLElement | null, section: SettingsSection) {
  if (leaf === null) return;
  leaf.scrollTop = 0;
  leaf.querySelector<HTMLElement>(`[data-section="${section}"]`)?.focus({ preventScroll: true });
}

function SettingsDialog({ shown }: { readonly shown: SettingsSection }) {
  const navigate = useNavigate();
  const titleId = useId();
  const pagesId = useId();
  const leafRef = useRef<HTMLDivElement>(null);
  const { dialogRef, closing, close, openDialog } = useClosingDialog();
  const veil = useVeilPress(close);

  const leave = () =>
    void navigate({
      to: ".",
      search: ({ settings: _closed, ...rest }) => rest,
      replace: true,
    });

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- scroll and focus, not state: a page can take focus only once it is no longer hidden, so the shown page starts at the top and takes focus after it renders.
  useLayoutEffect(() => showFromTop(leafRef.current, shown), [shown]);

  const goTo = (section: SettingsSection) => {
    if (section === shown) {
      showFromTop(leafRef.current, section);
    } else {
      void navigate({
        to: ".",
        search: (prev) => ({ ...prev, settings: section }),
        replace: true,
      });
    }
  };

  return (
    <dialog
      className="settings-window"
      data-closing={closing ? "" : undefined}
      aria-labelledby={titleId}
      ref={openDialog}
      onClose={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      onPointerDown={veil.onPointerDown}
      onPointerUp={veil.onPointerUp}
      onPointerCancel={veil.onPointerCancel}
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget) dialogRef.current?.close();
      }}
    >
      <SettingsSpine shown={shown} pagesId={pagesId} onGo={goTo} />
      <div className="settings-window__leaf">
        <SettingsHead titleId={titleId} onClose={close} />
        <div ref={leafRef} className="settings-window__body">
          <SettingsPages idPrefix={pagesId} shown={shown} />
        </div>
      </div>
    </dialog>
  );
}

function useClosingDialog() {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [closing, setClosing] = useState(false);
  const close = () => {
    if (reducedMotion()) dialogRef.current?.close();
    else setClosing(true);
  };
  const openDialog = (node: HTMLDialogElement | null) => {
    dialogRef.current = node;
    if (node !== null && !node.open) node.showModal();
  };
  return { dialogRef, closing, close, openDialog };
}

function useVeilPress(close: () => void) {
  const veilPressed = useRef(false);
  return {
    onPointerDown: (event: PointerEvent<HTMLDialogElement>) => {
      veilPressed.current = event.target === event.currentTarget;
    },
    onPointerUp: (event: PointerEvent<HTMLDialogElement>) => {
      if (veilPressed.current && event.target === event.currentTarget) close();
      veilPressed.current = false;
    },
    onPointerCancel: () => {
      veilPressed.current = false;
    },
  };
}

function SettingsSpine({
  shown,
  pagesId,
  onGo,
}: {
  readonly shown: SettingsSection;
  readonly pagesId: string;
  readonly onGo: (section: SettingsSection) => void;
}) {
  const t = useT();
  return (
    <nav className="settings-window__spine" aria-label={t.settings.sections}>
      <ul>
        {SETTINGS_SECTIONS.map((section) => {
          const Icon = SECTION_ICONS[section];
          return (
            <li key={section}>
              <button
                type="button"
                className="settings-window__section-link"
                aria-current={section === shown ? "page" : undefined}
                aria-controls={`${pagesId}-${section}`}
                onClick={() => onGo(section)}
              >
                <Icon className="settings-window__icon" aria-hidden="true" />
                {sectionTitle(t, section)}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SettingsHead({
  titleId,
  onClose,
}: {
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  const t = useT();
  return (
    <header className="settings-window__head">
      <h2 id={titleId}>{t.settings.title}</h2>
      <button
        type="button"
        className="button button--quiet settings-window__close"
        aria-label={t.settings.close}
        aria-keyshortcuts="Escape"
        onClick={onClose}
      >
        <kbd className="key" aria-hidden="true">
          {t.settings.closeKey}
        </kbd>
        <X className="settings-window__close-icon" aria-hidden="true" />
      </button>
    </header>
  );
}

function sectionTitle(t: ReturnType<typeof useT>, section: SettingsSection) {
  const titles: Record<SettingsSection, string> = {
    language: t.settings.language,
    appearance: t.appearance.title,
    text: t.text.title,
    "vault-folder": t.settings.vaultFolder,
    backup: t.backup.title,
    chatgpt: t.chatgpt.title,
    site: t.settings.site,
  };
  return titles[section];
}

function SettingsPage({
  section,
  idPrefix,
  shown,
  children,
}: {
  readonly section: SettingsSection;
  readonly idPrefix: string;
  readonly shown: SettingsSection;
  readonly children: ReactNode;
}) {
  const t = useT();
  return (
    <div
      className="settings-window__page"
      data-section={section}
      id={`${idPrefix}-${section}`}
      tabIndex={-1}
      role="group"
      aria-label={sectionTitle(t, section)}
      hidden={section !== shown}
    >
      {children}
    </div>
  );
}

function SettingsPages({
  idPrefix,
  shown,
}: {
  readonly idPrefix: string;
  readonly shown: SettingsSection;
}) {
  const t = useT();
  const settings = useAtomValue(settingsAtom);
  const current = AsyncResult.getOrElse(
    AsyncResult.map(settings, (view) => view.settings),
    () => null,
  );
  return (
    <>
      <SettingsPage section="language" idPrefix={idPrefix} shown={shown}>
        <LanguagePanel chosen={current?.language} />
      </SettingsPage>
      <SettingsPage section="appearance" idPrefix={idPrefix} shown={shown}>
        <AppearancePanel />
      </SettingsPage>
      <SettingsPage section="text" idPrefix={idPrefix} shown={shown}>
        <TextPanel />
      </SettingsPage>
      <SettingsPage section="vault-folder" idPrefix={idPrefix} shown={shown}>
        <Panel title={t.settings.vaultFolder} initial="rubric" level={3}>
          <div className="panel__body">
            <VaultChooser compact={false} hint={t.vaults.addHint} />
            <p className="field__hint vault-chooser__forget">{t.vaults.forgetHint}</p>
          </div>
        </Panel>
      </SettingsPage>
      <SettingsPage section="backup" idPrefix={idPrefix} shown={shown}>
        <BackupPanel />
      </SettingsPage>
      <SettingsPage section="chatgpt" idPrefix={idPrefix} shown={shown}>
        <Panel title={t.chatgpt.title} initial="rubric" level={3}>
          <div className="panel__body stack">
            <p className="field__hint">{t.chatgpt.intro}</p>
            <ChatGptConnection />
          </div>
        </Panel>
      </SettingsPage>
      <SettingsPage section="site" idPrefix={idPrefix} shown={shown}>
        <SitePanel folder={current?.siteFolder ?? null} website={current?.siteGitHub ?? null} />
      </SettingsPage>
    </>
  );
}

function LanguagePanel({ chosen }: { readonly chosen: Language | null | undefined }) {
  const t = useT();
  const setLanguage = useAtomSet(setLanguageAtom);
  return (
    <Panel title={t.settings.language} initial="rubric" level={3}>
      <div className="panel__body">
        <fieldset className="fieldset settings-window__fieldset">
          <legend className="sr-only">{t.settings.language}</legend>
          <div className="choice-list">
            {LANGUAGES.map((language) => (
              <label key={language} className="choice">
                <input
                  type="radio"
                  name="settings-language"
                  value={language}
                  checked={chosen === language}
                  onChange={() =>
                    setLanguage({ payload: { language }, reactivityKeys: KEYS.settings })
                  }
                />
                <span lang={language}>{t.languages[language]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Panel>
  );
}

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

function SitePanel({
  folder,
  website,
}: {
  readonly folder: string | null;
  readonly website: WebsiteOnGitHub | null;
}) {
  const t = useT();
  const [sheet, setSheet] = useState<SiteSheet>(null);
  const panel = useRef<HTMLDivElement>(null);
  const done = () => {
    setSheet(null);
    requestAnimationFrame(() => panel.current?.querySelector("button")?.focus());
  };
  return (
    <>
      <Panel title={t.settings.site} initial="accent" level={3}>
        <div className="panel__body field" ref={panel}>
          <SiteNow folder={folder} website={website} open={setSheet} />
        </div>
        {sheet === "folder" ? (
          <SiteFolderSheet initial={folder ?? ""} onDone={done} onClose={done} />
        ) : null}
        {sheet === "website" ? (
          <WebsiteSheet onDone={done} onUseFolder={() => setSheet("folder")} onClose={done} />
        ) : null}
        {sheet === "create" ? (
          <WebsiteCreateSheet onUseFolder={() => setSheet("folder")} onClose={done} />
        ) : null}
      </Panel>
      {website === null ? null : <OwnAddressPanel website={website} />}
    </>
  );
}
