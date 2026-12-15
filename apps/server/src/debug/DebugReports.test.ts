import * as NodeServices from "@effect/platform-node/NodeServices";
import { DEBUG_REPORT_DAYS, DEBUG_REPORTS_KEPT, type DebugReport } from "@glose/contracts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";
import * as NodeFS from "node:fs";

import * as Settings from "../settings/Settings.ts";
import { layerServices, makeDirs } from "../testkit/services.ts";
import { PNG, report } from "../testkit/debugReport.ts";
import { unzip } from "../testkit/zip.ts";
import { DebugReports } from "./DebugReports.ts";

const EPOCH = Date.UTC(2026, 11, 15, 10);
const DAY_MS = 86_400_000;

const reportsFolder = (dataDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folder = (yield* Path.Path).join(dataDir, "debug-reports");
    yield* fs.makeDirectory(folder, { recursive: true });
    return folder;
  });

const oldReport = (folder: string, name: string, age: number) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const file = (yield* Path.Path).join(folder, name);
    yield* fs.writeFileString(file, "report");
    yield* fs.utimes(file, new Date(EPOCH - age), new Date(EPOCH - age));
  });

const save = (input: DebugReport) =>
  DebugReports.pipe(Effect.flatMap((reports) => reports.save(input, "1.2.3")));

const turnOff = Settings.Settings.pipe(Effect.flatMap((settings) => settings.setDebugMode(false)));

it.layer(NodeServices.layer)("DebugReports", (it) => {
  it.effect("writes one zip with the report and the screenshot, the home folder as ~", () =>
    Effect.gen(function* () {
      const dirs = yield* makeDirs;
      const path = yield* Path.Path;
      const { file } = yield* save(report(dirs.homeDir)).pipe(Effect.provide(layerServices(dirs)));

      assert.strictEqual(path.dirname(file), path.join(dirs.dataDir, "debug-reports"));
      assert.match(path.basename(file), /^glose-debug-[\w-]+\.zip$/u);
      const files = unzip(NodeFS.readFileSync(file));
      assert.deepStrictEqual([...files.keys()], ["report.md", "screen.png"]);
      assert.deepStrictEqual(files.get("screen.png"), PNG);
      const markdown = files.get("report.md")?.toString("utf8") ?? "";
      assert.include(markdown, "## What went wrong");
      assert.include(markdown, "- Glose: 1.2.3 (web build abc1234)");
      assert.include(markdown, '/sources/$sourceId (sourceId="Deep Work")');
      assert.include(markdown, "web 10:22:02.000 rpc sources.get failed: StorageError");
      assert.include(markdown, 'alert "Could not read ~/Glose/x.md"');
      assert.notInclude(markdown, dirs.homeDir);
    }).pipe(Effect.scoped),
  );

  it.effect("writes no screenshot from the browser", () =>
    Effect.gen(function* () {
      const dirs = yield* makeDirs;
      const { file } = yield* save(report(dirs.homeDir, { screenshot: null })).pipe(
        Effect.provide(layerServices(dirs)),
      );
      const files = unzip(NodeFS.readFileSync(file));
      assert.deepStrictEqual([...files.keys()], ["report.md"]);
      assert.include(files.get("report.md")?.toString("utf8") ?? "", "- Screenshot: none");
    }).pipe(Effect.scoped),
  );

  it.effect("refuses to save while debug mode is off, and a screenshot that is not a PNG", () =>
    Effect.gen(function* () {
      const dirs = yield* makeDirs;
      const notPng = yield* save(
        report(dirs.homeDir, { screenshot: Buffer.from("<svg/>").toString("base64") }),
      ).pipe(Effect.flip, Effect.provide(layerServices(dirs)));
      assert.strictEqual(notPng._tag, "DebugReportRefused");

      const off = yield* turnOff.pipe(
        Effect.andThen(save(report(dirs.homeDir))),
        Effect.flip,
        Effect.provide(layerServices(dirs)),
      );
      assert.strictEqual(off._tag, "DebugModeOff");
    }).pipe(Effect.scoped),
  );

  it.effect(
    "deletes reports older than two weeks and leftovers, and leaves other files alone",
    () =>
      Effect.gen(function* () {
        const dirs = yield* makeDirs;
        const folder = yield* reportsFolder(dirs.dataDir);
        yield* TestClock.setTime(EPOCH);
        yield* oldReport(folder, "glose-debug-old.zip", DEBUG_REPORT_DAYS * DAY_MS + 60_000);
        yield* oldReport(folder, "glose-debug-recent.zip", (DEBUG_REPORT_DAYS - 1) * DAY_MS);
        yield* oldReport(folder, "notes.txt", 30 * DAY_MS);
        yield* oldReport(folder, "glose-debug-crashed.zip.glose-tmp", 60_000);

        yield* save(report(dirs.homeDir)).pipe(Effect.provide(layerServices(dirs)));

        const left = yield* FileSystem.FileSystem.pipe(
          Effect.flatMap((fs) => fs.readDirectory(folder)),
        );
        assert.notInclude(left, "glose-debug-old.zip");
        assert.include(left, "glose-debug-recent.zip");
        assert.include(left, "notes.txt");
        assert.notInclude(left, "glose-debug-crashed.zip.glose-tmp");
      }).pipe(Effect.scoped),
  );

  it.effect("keeps only the newest reports", () =>
    Effect.gen(function* () {
      const dirs = yield* makeDirs;
      const folder = yield* reportsFolder(dirs.dataDir);
      yield* TestClock.setTime(EPOCH);
      yield* Effect.forEach(
        Array.from({ length: DEBUG_REPORTS_KEPT }, (_, index) => index),
        (index) => oldReport(folder, `glose-debug-${index}.zip`, (index + 1) * 60_000),
      );

      yield* save(report(dirs.homeDir)).pipe(Effect.provide(layerServices(dirs)));

      const left = yield* FileSystem.FileSystem.pipe(
        Effect.flatMap((fs) => fs.readDirectory(folder)),
      );
      assert.strictEqual(left.length, DEBUG_REPORTS_KEPT);
      assert.notInclude(left, `glose-debug-${DEBUG_REPORTS_KEPT - 1}.zip`);
      assert.include(left, "glose-debug-0.zip");
    }).pipe(Effect.scoped),
  );
});
