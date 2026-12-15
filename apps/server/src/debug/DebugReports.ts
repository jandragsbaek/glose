import {
  DEBUG_EVENTS_KEPT,
  DEBUG_MODE_DEFAULT,
  DEBUG_REPORT_DAYS,
  DEBUG_REPORTS_KEPT,
  type DebugReport,
  type DebugReportSaved,
  DebugModeOff,
  DebugReportRefused,
  debugModeOn,
  type SettingsView,
  redact,
  StorageError,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as ErrorReporter from "effect/ErrorReporter";
import * as FileSystem from "effect/FileSystem";
import type * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as Tracer from "effect/Tracer";
import * as NodeCrypto from "node:crypto";
import * as NodeOS from "node:os";

import * as ServerConfig from "../config.ts";
import * as Settings from "../settings/Settings.ts";
import { writePrivateBytesAtomic } from "../storage.ts";
import { reportMarkdown, type ServerFailure } from "./reportMarkdown.ts";
import { zip } from "./zip.ts";

export class DebugReports extends Context.Service<
  DebugReports,
  {
    readonly reporter: ErrorReporter.ErrorReporter;
    readonly setDebugMode: (on: boolean) => Effect.Effect<SettingsView, StorageError>;
    readonly save: (
      report: DebugReport,
      version: string,
    ) => Effect.Effect<DebugReportSaved, DebugModeOff | DebugReportRefused | StorageError>;
  }
>()("glose/DebugReports") {}

const DAY_MS = 24 * 60 * 60 * 1000;
const LONGEST_DETAIL = 4000;
const REPORT_NAME = /^glose-debug-[\w-]+\.zip$/u;
const LEFTOVER_NAME = /^glose-debug-[\w-]+\.zip\.glose-tmp$/u;
const LONGEST_MESSAGE = 200;
const MOST_FRAMES = 15;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isPng = (bytes: Uint8Array) => PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);

const reportName = (at: Date) =>
  `glose-debug-${at.toISOString().replaceAll(/[:.]/gu, "-")}-${NodeCrypto.randomBytes(3).toString("hex")}.zip`;

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const methodOf = (fiber: Fiber.Fiber<unknown, unknown>) => {
  const span = Context.getOrUndefined(fiber.context, Tracer.ParentSpan);
  return span?._tag === "Span" ? span.name : null;
};

const remember = (failures: Array<ServerFailure>, failure: ServerFailure) => {
  const last = failures.at(-1);
  if (
    last?.method === failure.method &&
    last.error === failure.error &&
    last.detail === failure.detail
  ) {
    failures[failures.length - 1] = { ...failure, count: last.count + 1 };
    return;
  }
  failures.push(failure);
  if (failures.length > DEBUG_EVENTS_KEPT) failures.shift();
};

const failureDetail = (error: Error) => {
  const message = (error.message.split("\n")[0] ?? "").slice(0, LONGEST_MESSAGE);
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /u.test(line))
    .slice(0, MOST_FRAMES);
  return [`${error.name}: ${message}`, ...frames].join("\n").slice(0, LONGEST_DETAIL);
};

interface Recording {
  on: boolean;
  readonly failures: Array<ServerFailure>;
}

const failureReporter = (recording: Recording) =>
  ErrorReporter.make(({ error, fiber, timestamp }) => {
    if (!recording.on) return;
    remember(recording.failures, {
      at: new Date(Number(timestamp / 1_000_000n)).toISOString(),
      method: methodOf(fiber),
      error: error.name,
      detail: failureDetail(error),
      count: 1,
    });
  });

const modifiedAt = (info: FileSystem.File.Info) =>
  Option.match(info.mtime, { onNone: () => 0, onSome: (at) => at.getTime() });

const prune = Effect.fn("DebugReports.prune")(function* (folder: string, now: number) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  if (!(yield* fs.exists(folder))) return;
  const names = yield* fs.readDirectory(folder);
  yield* Effect.forEach(
    names.filter((name) => LEFTOVER_NAME.test(name)),
    (name) => fs.remove(path.join(folder, name)).pipe(Effect.ignore),
    { discard: true },
  );
  const files = names
    .filter((name) => REPORT_NAME.test(name))
    .map((name) => path.join(folder, name));
  const stats = yield* Effect.forEach(files, (file) =>
    fs.stat(file).pipe(
      Effect.map((info) => (info.type === "File" ? [{ file, at: modifiedAt(info) }] : [])),
      Effect.orElseSucceed(() => []),
    ),
  );
  const dated = stats.flat();
  const stale = dated
    .toSorted((a, b) => b.at - a.at)
    .filter(
      (report, index) =>
        index >= DEBUG_REPORTS_KEPT || now - report.at > DEBUG_REPORT_DAYS * DAY_MS,
    );
  yield* Effect.forEach(stale, (report) => fs.remove(report.file), { discard: true });
});

const decodeScreenshot = (report: DebugReport) => {
  if (report.screenshot === null) return Effect.succeed(null);
  const png = Buffer.from(report.screenshot, "base64");
  return isPng(png)
    ? Effect.succeed(png)
    : Effect.fail(new DebugReportRefused({ reason: "not-a-png" }));
};

const about = (version: string, vaultFolder: string | null, screenshot: boolean) => ({
  version,
  platform: process.platform,
  arch: process.arch,
  node: process.version,
  osRelease: NodeOS.release(),
  vaultFolder,
  screenshot,
});

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const settings = yield* Settings.Settings;
  const { dataDir, homeDir } = yield* ServerConfig.ServerConfig;
  const folder = path.join(dataDir, "debug-reports");
  const lock = yield* Semaphore.make(1);
  const recording: Recording = {
    on: yield* settings.get.pipe(
      Effect.map((view) => debugModeOn(view.settings)),
      Effect.orElseSucceed(() => DEBUG_MODE_DEFAULT),
    ),
    failures: [],
  };
  const services = Effect.provideService(FileSystem.FileSystem, fs);
  const withPath = Effect.provideService(Path.Path, path);

  yield* lock
    .withPermit(Effect.flatMap(Clock.currentTimeMillis, (now) => prune(folder, now)))
    .pipe(services, withPath, Effect.ignore);

  const write = (file: string, bytes: Uint8Array, now: number) =>
    lock.withPermit(
      fs.makeDirectory(folder, { recursive: true }).pipe(
        Effect.andThen(writePrivateBytesAtomic(fs, file, bytes)),
        Effect.mapError(storageError),
        Effect.tap(() => prune(folder, now).pipe(services, withPath, Effect.ignore)),
      ),
    );

  const save = Effect.fn("DebugReports.save")(function* (report: DebugReport, version: string) {
    const { settings: current } = yield* settings.get;
    if (!debugModeOn(current)) return yield* new DebugModeOff();
    const png = yield* decodeScreenshot(report);
    const now = yield* Clock.currentTimeMillis;
    const markdown = reportMarkdown(
      report,
      about(version, current.vaultFolder, png !== null),
      recording.failures,
    );
    const entries = [
      { name: "report.md", data: Buffer.from(redact(markdown, homeDir), "utf8") },
      ...(png === null ? [] : [{ name: "screen.png", data: png }]),
    ];
    const file = path.join(folder, reportName(new Date(now)));
    yield* write(file, zip(entries, new Date(now)), now);
    return { file };
  });

  const toggle = yield* Semaphore.make(1);
  const setDebugMode = (on: boolean) =>
    toggle.withPermit(
      settings.setDebugMode(on).pipe(
        Effect.tap((view) =>
          Effect.sync(() => {
            recording.on = debugModeOn(view.settings);
            if (!recording.on) recording.failures.length = 0;
          }),
        ),
        Effect.uninterruptible,
      ),
    );

  return DebugReports.of({ reporter: failureReporter(recording), setDebugMode, save });
});

export const layer = Layer.effect(DebugReports, make);

export const layerReporter = ErrorReporter.layer(
  [DebugReports.pipe(Effect.map((reports) => reports.reporter))],
  { mergeWithExisting: true },
);
