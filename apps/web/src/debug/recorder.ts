import {
  DEBUG_EVENTS_KEPT,
  DEBUG_MODE_DEFAULT,
  type DebugEvent,
  type DebugEventKind,
} from "@glose/contracts";

import { clip, describe, isEditor } from "./describe.ts";

const LONGEST_DETAIL = 600;
const STACK_LINES = 6;

interface Located {
  readonly pathname: string;
  readonly searchStr: string;
  readonly search: { readonly settings?: string };
}

let recording = DEBUG_MODE_DEFAULT;
let last: Located | null = null;
const events: Array<DebugEvent> = [];

export const record = (kind: DebugEventKind, detail: string) => {
  if (!recording) return;
  events.push({ at: new Date().toISOString(), kind, detail: detail.slice(0, LONGEST_DETAIL) });
  if (events.length > DEBUG_EVENTS_KEPT) events.shift();
};

export const recordedEvents = (): ReadonlyArray<DebugEvent> => [...events];

export const setRecording = (on: boolean) => {
  recording = on;
  if (on) return;
  events.length = 0;
  last = null;
};

export const errorLine = (error: unknown) => {
  if (!(error instanceof Error)) return clip(String(error), 200);
  const stack = (error.stack ?? "").split("\n").slice(1, STACK_LINES).join("\n");
  return `${error.name}: ${clip(error.message, 200)}${stack === "" ? "" : `\n${stack}`}`;
};

const CLICKABLE =
  "button, a[href], input, select, textarea, summary, label, [role], [contenteditable='true'], .cm-editor";

const onClick = (event: MouseEvent) => {
  if (!(event.target instanceof Element)) return;
  const target = event.target.closest(CLICKABLE);
  if (target === null || target.closest("[data-debug-unrecorded]") !== null) return;
  const editor = target.closest(".cm-editor") ?? (isEditor(target) ? target : null);
  record("click", editor === null ? describe(target) : `in ${describe(editor)}`);
};

const onError = (event: ErrorEvent) => {
  const where = event.filename === "" ? "" : ` at ${event.filename}:${event.lineno}`;
  record("error", `${errorLine(event.error ?? event.message)}${where}`);
};

const onRejection = (event: PromiseRejectionEvent) => {
  record("error", `Unhandled rejection: ${errorLine(event.reason)}`);
};

export const recordLocation = (location: Located) => {
  if (!recording) return;
  const before = last;
  last = location;
  if (before?.pathname === location.pathname && before.searchStr === location.searchStr) return;
  const settingsBefore = before?.search.settings;
  const settingsNow = location.search.settings;
  if (before?.pathname === location.pathname && settingsBefore !== settingsNow) {
    record("settings", settingsNow === undefined ? "closed" : `page ${settingsNow}`);
    return;
  }
  record("navigation", `${location.pathname}${location.searchStr}`);
};

let installed = false;

export const installRecorder = () => {
  if (installed) return;
  installed = true;
  document.addEventListener("click", onClick, { capture: true });
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
};
