import {
  DESKTOP_IPC,
  type UpdatesOffReason,
  type UpdatesStatus,
  updatesNextStep,
} from "@glose/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Electron from "electron";
import { autoUpdater, type UpdateCheckResult } from "electron-updater";

import * as Status from "./updatesStatus.ts";

const FIRST_CHECK_DELAY = Duration.seconds(10);
const CHECK_INTERVAL = Duration.hours(1);

interface Tracker {
  status: UpdatesStatus;
  installing: boolean;
}

const offReason = (): UpdatesOffReason | null => {
  if (!Electron.app.isPackaged) return "not-installed";
  if (process.platform === "darwin") return "unsigned-mac";
  if (process.platform === "linux" && (process.env["APPIMAGE"] ?? "") === "") {
    return "not-appimage";
  }
  return null;
};

const publish = (tracker: Tracker, next: UpdatesStatus) => {
  tracker.status = next;
  for (const window of Electron.BrowserWindow.getAllWindows()) {
    window.webContents.send(DESKTOP_IPC.updatesChanged, next);
  }
};

const advance = (tracker: Tracker, step: (on: Status.On) => Status.On) => {
  if (tracker.status._tag === "On") publish(tracker, step(tracker.status));
};

const nextStep = (tracker: Tracker) =>
  tracker.status._tag === "On" ? updatesNextStep(tracker.status) : "wait";

const foundVersion = (result: UpdateCheckResult | null) =>
  result?.isUpdateAvailable === true ? result.updateInfo.version : null;

const recordCheck = (tracker: Tracker, result: UpdateCheckResult | null) =>
  Effect.sync(() => {
    const version = foundVersion(result);
    advance(tracker, (on) => Status.checked(on, version, Date.now()));
  });

const failCheck = (tracker: Tracker, requested: boolean, cause: unknown) =>
  Effect.sync(() =>
    advance(tracker, requested ? Status.checkFailed : Status.checkFailedQuietly),
  ).pipe(Effect.andThen(Effect.logWarning("Update check failed.", cause)));

const check = (tracker: Tracker, requested: boolean) =>
  Effect.suspend(() => {
    if (tracker.status._tag !== "On" || tracker.status.activity !== "idle") return Effect.void;
    advance(tracker, Status.checkStarted);
    return Effect.tryPromise(() => autoUpdater.checkForUpdates()).pipe(
      Effect.tap((result) => recordCheck(tracker, result)),
      Effect.catch((error) => failCheck(tracker, requested, error.cause)),
      Effect.asVoid,
    );
  });

const recordDownload = (tracker: Tracker, version: string) =>
  Effect.sync(() => advance(tracker, (on) => Status.downloaded(on, version)));

const failDownload = (tracker: Tracker, cause: unknown) =>
  Effect.sync(() => advance(tracker, Status.downloadFailed)).pipe(
    Effect.andThen(Effect.logWarning("Update download failed.", cause)),
  );

const download = (tracker: Tracker) =>
  Effect.suspend(() => {
    if (tracker.status._tag !== "On" || nextStep(tracker) !== "download") return Effect.void;
    const version = tracker.status.availableVersion;
    if (version === null) return Effect.void;
    advance(tracker, Status.downloadStarted);
    return Effect.tryPromise(() => autoUpdater.downloadUpdate()).pipe(
      Effect.tap(() => recordDownload(tracker, version)),
      Effect.catch((error) => failDownload(tracker, error.cause)),
      Effect.asVoid,
    );
  });

const markInstallFailed = (tracker: Tracker) => {
  tracker.installing = false;
  advance(tracker, Status.installFailed);
};

const install = (tracker: Tracker) =>
  Effect.sync(() => {
    if (nextStep(tracker) !== "install") return;
    tracker.installing = true;
    autoUpdater.quitAndInstall(true, true);
  }).pipe(
    Effect.catchDefect((cause) =>
      Effect.sync(() => markInstallFailed(tracker)).pipe(
        Effect.andThen(Effect.logWarning("Update install failed.", cause)),
      ),
    ),
  );

const fromApp = (event: Electron.IpcMainInvokeEvent, appOrigin: string) => {
  const url = event.senderFrame?.url;
  return url !== undefined && URL.canParse(url) && new URL(url).origin === appOrigin;
};

const answerWindow = (tracker: Tracker, appOrigin: string) => {
  const handle = (channel: string, run: () => Promise<unknown>) =>
    Electron.ipcMain.handle(channel, (event) =>
      fromApp(event, appOrigin) ? run() : Promise.reject(new Error("Not from the Glose window.")),
    );
  handle(DESKTOP_IPC.updatesStatus, () => Promise.resolve(tracker.status));
  handle(DESKTOP_IPC.updatesCheck, () => Effect.runPromise(check(tracker, true)));
  handle(DESKTOP_IPC.updatesDownload, () => Effect.runPromise(download(tracker)));
  handle(DESKTOP_IPC.updatesInstall, () => Effect.runPromise(install(tracker)));
};

const followUpdater = (tracker: Tracker) => {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("download-progress", (progress) =>
    advance(tracker, (on) => Status.downloadProgressed(on, progress.percent)),
  );
  autoUpdater.on("error", (error) => {
    if (!tracker.installing) return;
    markInstallFailed(tracker);
    Effect.runFork(Effect.logWarning("Update install failed.", error));
  });
};

export const start = Effect.fn("Updates.start")(function* (appOrigin: string) {
  const tracker: Tracker = {
    status: Status.initial(Electron.app.getVersion(), offReason()),
    installing: false,
  };
  answerWindow(tracker, appOrigin);
  if (tracker.status._tag === "Off") return;
  followUpdater(tracker);
  yield* Effect.sleep(FIRST_CHECK_DELAY).pipe(
    Effect.andThen(check(tracker, false).pipe(Effect.repeat(Schedule.spaced(CHECK_INTERVAL)))),
    Effect.forkScoped,
  );
});
