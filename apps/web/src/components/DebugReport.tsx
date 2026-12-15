import { useAtomSet } from "@effect/atom-react";
import {
  DEBUG_REPORT_DAYS,
  DEBUG_REPORTS_KEPT,
  type DebugReport,
  type Language,
} from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { Bug } from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { createPortal } from "react-dom";

import { setRecording } from "../debug/recorder.ts";
import { captureScreen, collectReport, downloadReport } from "../debug/report.ts";
import { useT } from "../i18n/I18n.tsx";
import { KEYS } from "../state/keys.ts";
import { saveDebugReportAtom, setDebugModeAtom } from "../state/debug.ts";
import { Notice, Panel } from "./ui.tsx";
import { isMac } from "./WritingDeskBar.tsx";

type Saving =
  | { readonly step: "idle" }
  | { readonly step: "saving" }
  | { readonly step: "saved"; readonly file: string }
  | { readonly step: "downloaded" }
  | { readonly step: "off" };

interface DebugReports {
  readonly on: boolean;
  readonly saving: Saving;
  readonly save: () => void;
  readonly panelId: string;
}

const DebugReportsContext = createContext<DebugReports | null>(null);

const shortcutLabel = () => (isMac() ? "⇧⌘D" : "Ctrl+Shift+D");

const isShortcut = (event: KeyboardEvent) =>
  event.key.toLowerCase() === "d" &&
  event.shiftKey &&
  !event.altKey &&
  (isMac() ? event.metaKey : event.ctrlKey);

const outcome = (exit: Exit.Exit<{ readonly file: string }, { readonly _tag: string }>) => {
  if (Exit.isSuccess(exit)) return { step: "saved", file: exit.value.file } as const;
  const failure = Cause.findErrorOption(exit.cause);
  return Option.isSome(failure) && failure.value._tag === "DebugModeOff"
    ? ({ step: "off" } as const)
    : ({ step: "downloaded" } as const);
};

const topModal = () => {
  const focused = document.activeElement?.closest("dialog:modal") ?? null;
  return focused ?? Array.from(document.querySelectorAll("dialog:modal")).at(-1) ?? null;
};

function useSaveReport(language: Language, panel: RefObject<HTMLDivElement | null>) {
  const [saving, setSaving] = useState<Saving>({ step: "idle" });
  const [host, setHost] = useState<Element | null>(null);
  const busy = useRef(false);
  const saveReport = useAtomSet(saveDebugReportAtom, { mode: "promiseExit" });

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (panel.current?.matches(":popover-open") === true) panel.current.hidePopover();
      const report: DebugReport = collectReport(language, await captureScreen());
      setSaving({ step: "saving" });
      const next = outcome(await saveReport({ payload: report }));
      if (next.step === "downloaded") downloadReport(report);
      setHost(topModal());
      setSaving(next);
    } finally {
      busy.current = false;
    }
  };
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the popover opens after React has put it where it can be clicked: in the open modal window, else beside the page.
  useEffect(() => {
    const shown = panel.current;
    if (saving.step === "idle" || saving.step === "saving" || shown === null) return;
    if (shown.isConnected && !shown.matches(":popover-open")) shown.showPopover();
  }, [saving, panel]);
  return { saving, host, save: () => void save() };
}

export function useDebugRecording(on: boolean | null) {
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the recorder lives outside React: once the computer's setting is read (Setup included), it keeps events only while debug mode is on and forgets them when it turns off.
  useEffect(() => {
    if (on !== null) setRecording(on);
  }, [on]);
}

export function DebugReportsProvider({
  on,
  language,
  children,
}: {
  readonly on: boolean;
  readonly language: Language;
  readonly children: ReactNode;
}) {
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const { saving, host, save } = useSaveReport(language, panel);

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a key listener, not state: Ctrl+Shift+D (⇧⌘D) saves a debug report on every screen, Settings and Review included.
  useEffect(() => {
    if (!on) return undefined;
    const listen = (event: KeyboardEvent) => {
      if (!isShortcut(event) || event.repeat) return;
      event.preventDefault();
      save();
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [on, save]);

  return (
    <DebugReportsContext value={{ on, saving, save, panelId }}>
      {children}
      {host === null ? (
        <SavedPanel id={panelId} ref={panel} saving={saving} />
      ) : (
        createPortal(<SavedPanel id={panelId} ref={panel} saving={saving} />, host)
      )}
    </DebugReportsContext>
  );
}

export function DebugReportItem() {
  const t = useT();
  const reports = use(DebugReportsContext);
  if (reports === null || !reports.on) return null;
  const busy = reports.saving.step === "saving";
  return (
    <button
      type="button"
      className="status-bar__item status-bar__debug"
      data-debug-unrecorded=""
      title={t.debug.saveTitle(shortcutLabel())}
      aria-keyshortcuts={isMac() ? "Meta+Shift+D" : "Control+Shift+D"}
      aria-busy={busy || undefined}
      onClick={reports.save}
    >
      <Bug className="status-bar__icon" aria-hidden="true" />
      <span>{busy ? t.debug.saving : t.debug.save}</span>
    </button>
  );
}

function SavedPanel({
  id,
  ref,
  saving,
}: {
  readonly id: string;
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly saving: Saving;
}) {
  const t = useT();
  const title = saving.step === "saved" ? t.debug.saved : t.debug.notSaved;
  return (
    <div
      id={id}
      ref={ref}
      popover="auto"
      className="status-panel status-panel--debug"
      data-debug-unrecorded=""
    >
      <Panel title={title} initial="accent">
        <div className="panel__body">
          {saving.step === "saved" ? <SavedFile file={saving.file} /> : null}
          {saving.step === "downloaded" ? (
            <Notice tone="warning" title={t.debug.notSaved}>
              <p>{t.debug.downloaded}</p>
            </Notice>
          ) : null}
          {saving.step === "off" ? <p className="status-panel__off">{t.debug.off}</p> : null}
        </div>
      </Panel>
    </div>
  );
}

function SavedFile({ file }: { readonly file: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const desktop = window.gloseDesktop?.debug;
  return (
    <div className="debug-saved">
      <dl className="facts">
        <dt>{t.debug.file}</dt>
        <dd>
          <code className="call debug-saved__file">{file}</code>
        </dd>
      </dl>
      <p className="field__hint">{t.debug.handOver}</p>
      <div className="button-row">
        {desktop === undefined ? null : (
          <button
            type="button"
            className="button button--primary"
            onClick={() => void desktop.showInFolder(file)}
          >
            {t.debug.showInFolder}
          </button>
        )}
        <button
          type="button"
          className="button"
          onClick={() => {
            void navigator.clipboard.writeText(file).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? t.debug.copied : t.debug.copyPath}
        </button>
      </div>
    </div>
  );
}

export function DebugPanel({ on }: { readonly on: boolean }) {
  const t = useT();
  const setDebugMode = useAtomSet(setDebugModeAtom);
  return (
    <Panel title={t.debug.title} initial="accent" level={3}>
      <div className="panel__body stack">
        <label className="choice">
          <input
            type="checkbox"
            checked={on}
            onChange={(event) =>
              setDebugMode({
                payload: { on: event.target.checked },
                reactivityKeys: KEYS.settings,
              })
            }
          />
          <span>{t.debug.record}</span>
        </label>
        <p className="field__hint">{t.debug.recordLead}</p>
        <p className="field__hint">
          {t.debug.ways} <kbd className="key">{shortcutLabel()}</kbd>
        </p>
        <p className="field__hint">{t.debug.share}</p>
        <p className="field__hint">{t.debug.kept(DEBUG_REPORTS_KEPT, DEBUG_REPORT_DAYS)}</p>
      </div>
    </Panel>
  );
}
