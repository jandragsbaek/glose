import { type DebugReport, type DebugRoute, type Language, redact } from "@glose/contracts";

import { router } from "../router.ts";
import { currentAppearance } from "../theme/appearance.ts";
import { describe } from "./describe.ts";
import { screenOutline } from "./outline.ts";
import { recordedEvents } from "./recorder.ts";

const OPEN_DIALOGS = "dialog[open], [role='dialog'], [role='alertdialog'], [popover]:popover-open";

const routes = (): Array<DebugRoute> =>
  router.state.matches.map((match) => ({
    id: match.routeId,
    params: Object.fromEntries(Object.entries(match.params)),
  }));

const dialogs = () =>
  Array.from(document.querySelectorAll(OPEN_DIALOGS), (dialog) => describe(dialog)).slice(0, 10);

const focused = () => {
  const active = document.activeElement;
  return active === null || active === document.body ? null : describe(active).slice(0, 300);
};

const nextPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });

export const captureScreen = async (): Promise<string | null> => {
  const debug = window.gloseDesktop?.debug;
  if (debug === undefined) return null;
  const root = document.documentElement;
  root.dataset["debugCapture"] = "";
  try {
    await nextPaint();
    return await debug.capture();
  } catch {
    return null;
  } finally {
    delete root.dataset["debugCapture"];
  }
};

export const collectReport = (language: Language, screenshot: string | null): DebugReport => {
  const appearance = currentAppearance();
  const search = router.state.location.search;
  return {
    capturedAt: new Date().toISOString(),
    build: import.meta.env.VITE_GLOSE_BUILD,
    client: window.gloseDesktop === undefined ? "browser" : "desktop",
    userAgent: navigator.userAgent.slice(0, 400),
    language,
    theme: appearance.theme,
    mode: appearance.mode,
    appearance: appearance.appearance,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: window.devicePixelRatio,
    },
    address: `${router.state.location.pathname}${router.state.location.searchStr}`.slice(0, 2000),
    routes: routes().slice(0, 20),
    settingsPage: search.settings ?? null,
    dialogs: dialogs(),
    focus: focused(),
    events: [...recordedEvents()],
    outline: screenOutline().slice(0, 200_000),
    screenshot,
  };
};

export const downloadReport = (report: DebugReport) => {
  const hidden: unknown = JSON.parse(
    JSON.stringify({ ...report, screenshot: null }),
    (_key, value: unknown) => (typeof value === "string" ? redact(value, null) : value),
  );
  const text = redact(JSON.stringify(hidden, null, 2), null);
  const blob = new Blob([text], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `glose-debug-${report.capturedAt.replaceAll(/[:.]/gu, "-")}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};
