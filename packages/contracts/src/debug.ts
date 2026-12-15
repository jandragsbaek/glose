import * as Schema from "effect/Schema";

import { Language } from "./settings.ts";

export const DEBUG_EVENTS_KEPT = 50;
export const DEBUG_REPORTS_KEPT = 20;
export const DEBUG_REPORT_DAYS = 14;

const text = (most: number) => Schema.String.pipe(Schema.check(Schema.isMaxLength(most)));

export const DebugEventKind = Schema.Literals(["navigation", "settings", "click", "error", "rpc"]);
export type DebugEventKind = typeof DebugEventKind.Type;

export const DebugEvent = Schema.Struct({
  at: text(40),
  kind: DebugEventKind,
  detail: text(2000),
});
export type DebugEvent = typeof DebugEvent.Type;

export const DebugRoute = Schema.Struct({
  id: text(200),
  params: Schema.Record(Schema.String, text(300)),
});
export type DebugRoute = typeof DebugRoute.Type;

export const DebugReport = Schema.Struct({
  capturedAt: text(40),
  build: text(80),
  client: Schema.Literals(["desktop", "browser"]),
  userAgent: text(400),
  language: Language,
  theme: text(40),
  mode: text(20),
  appearance: Schema.Literals(["light", "dark"]),
  viewport: Schema.Struct({
    width: Schema.Int,
    height: Schema.Int,
    pixelRatio: Schema.Number,
  }),
  address: text(2000),
  routes: Schema.Array(DebugRoute).pipe(Schema.check(Schema.isMaxLength(20))),
  settingsPage: Schema.NullOr(text(40)),
  dialogs: Schema.Array(text(200)).pipe(Schema.check(Schema.isMaxLength(10))),
  focus: Schema.NullOr(text(300)),
  events: Schema.Array(DebugEvent).pipe(Schema.check(Schema.isMaxLength(DEBUG_EVENTS_KEPT))),
  outline: text(200_000),
  screenshot: Schema.NullOr(text(16_000_000)),
});
export type DebugReport = typeof DebugReport.Type;

export const DebugReportSaved = Schema.Struct({ file: Schema.String });
export type DebugReportSaved = typeof DebugReportSaved.Type;

export class DebugModeOff extends Schema.TaggedError<DebugModeOff>()("DebugModeOff", {}) {}

export const DebugReportRefusedReason = Schema.Literals(["not-a-png"]);

export class DebugReportRefused extends Schema.TaggedError<DebugReportRefused>()(
  "DebugReportRefused",
  { reason: DebugReportRefusedReason },
) {}
