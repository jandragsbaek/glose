import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { createRootRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { debugModeOn, type Language } from "@glose/contracts";

import { DebugReportsProvider, useDebugRecording } from "../components/DebugReport.tsx";
import { PlanNotice } from "../components/PlanNotice.tsx";
import { Rail } from "../components/Rail.tsx";
import { Setup } from "../components/Setup.tsx";
import { BackupSheet } from "../components/Backup.tsx";
import { SettingsWindow, validateSettingsSearch } from "../components/SettingsWindow.tsx";
import { StatusBar } from "../components/StatusBar.tsx";
import {
  AddVaultSheet,
  OpeningVeil,
  useFollowVaultSwitch,
  VaultChooser,
} from "../components/Vaults.tsx";
import { Notice, Page } from "../components/ui.tsx";
import { I18nProvider, systemLanguage, useT } from "../i18n/I18n.tsx";
import { settingsAtom } from "../state/vault.ts";

import "@fontsource/public-sans/400.css";
import "@fontsource/public-sans/500.css";
import "@fontsource/public-sans/600.css";
import "@fontsource/public-sans/700.css";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/cinzel-decorative/700.css";
import "@fontsource/fira-code/400.css";
import "@fontsource/fira-code/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/400-italic.css";
import "@fontsource/ibm-plex-mono/700.css";
import "@fontsource/ibm-plex-mono/700-italic.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/400-italic.css";
import "@fontsource/source-serif-4/700.css";
import "@fontsource/source-serif-4/700-italic.css";
import "../styles/app.css";

export const Route = createRootRoute({
  component: Root,
  notFoundComponent: NotFound,
  validateSearch: validateSettingsSearch,
});

const FOCUS_SCREENS: ReadonlySet<string> = new Set(["/review"]);

function Root() {
  const settings = useAtomValue(settingsAtom);
  const focus = useRouterState({ select: (state) => FOCUS_SCREENS.has(state.location.pathname) });
  const navigate = useNavigate();
  useFollowVaultSwitch();
  const [setupPhase, setSetupPhase] = useState<"none" | "open" | "done">("none");
  const settingUp = setupPhase === "open";
  useDebugRecording(AsyncResult.isSuccess(settings) ? debugModeOn(settings.value.settings) : null);
  const needsSetup =
    AsyncResult.isSuccess(settings) && settings.value.settings.vaultFolder === null;
  if (needsSetup && setupPhase === "none") setSetupPhase("open");
  const finishSetup = (sourceId: string | null) => {
    setSetupPhase("done");
    void (sourceId === null
      ? navigate({ to: "/" })
      : navigate({ to: "/sources/$sourceId", params: { sourceId } }));
  };
  return AsyncResult.matchWithError(settings, {
    onInitial: () => null,
    onError: () => (
      <I18nProvider language={systemLanguage()}>
        <BootError />
      </I18nProvider>
    ),
    onDefect: () => (
      <I18nProvider language={systemLanguage()}>
        <BootError />
      </I18nProvider>
    ),
    onSuccess: ({ value }) => {
      const language = value.settings.language ?? systemLanguage();
      const on = debugModeOn(value.settings);
      const missing = value.vaultMissing ? value.settings.vaultFolder : null;
      return (
        <Screen language={language} debug={on}>
          {settingUp ? (
            <Setup view={value} initialLanguage={language} onFinish={finishSetup} />
          ) : (
            <Shown language={language} focus={focus} missing={missing} />
          )}
        </Screen>
      );
    },
  });
}

function Screen({
  language,
  debug,
  children,
}: {
  readonly language: Language;
  readonly debug: boolean;
  readonly children: ReactNode;
}) {
  return (
    <I18nProvider language={language}>
      <DebugReportsProvider on={debug} language={language}>
        {children}
      </DebugReportsProvider>
    </I18nProvider>
  );
}

function Shown({
  language,
  focus,
  missing,
}: {
  readonly language: Language;
  readonly focus: boolean;
  readonly missing: string | null;
}) {
  if (missing !== null) {
    return (
      <>
        <VaultMissing folder={missing} />
        <AddVaultSheet />
        <OpeningVeil />
      </>
    );
  }
  if (focus) return <Outlet />;
  return (
    <>
      <div className="frame">
        <Rail language={language} />
        <div className="frame__body">
          <main className="main">
            <Outlet />
          </main>
          <StatusBar />
        </div>
      </div>
      <SettingsWindow />
      <PlanNotice />
      <BackupSheet />
      <AddVaultSheet />
      <OpeningVeil />
    </>
  );
}

function VaultMissing({ folder }: { readonly folder: string }) {
  const t = useT();
  return (
    <main className="main">
      <Page title={t.vaults.missingTitle}>
        <div className="narrow stack">
          <p>{t.vaults.missing(folder)}</p>
          <p className="field__hint">{t.vaults.missingHint}</p>
          <VaultChooser compact={false} hint={t.vaults.addHint} />
        </div>
      </Page>
    </main>
  );
}

function BootError() {
  const t = useT();
  const refresh = useAtomRefresh(settingsAtom);
  return (
    <main className="main">
      <Page title={t.app.name}>
        <div className="narrow">
          <Notice tone="error" title={t.errors.storage}>
            <p>{t.errors.storageRecovery}</p>
          </Notice>
          <p style={{ marginTop: 16 }}>
            <button type="button" className="button" onClick={refresh}>
              {t.common.retry}
            </button>
          </p>
        </div>
      </Page>
    </main>
  );
}

function NotFound() {
  const t = useT();
  return (
    <Page title={t.errors.notFoundTitle}>
      <p className="empty">{t.errors.notFound}</p>
      <p style={{ marginTop: 16 }}>
        <Link to="/" className="button">
          {t.errors.backToToday}
        </Link>
      </p>
    </Page>
  );
}
