import { DESKTOP_IPC } from "@glose/contracts/desktop";
import * as Electron from "electron";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const WIDEST_SCREENSHOT = 1600;
const REPORT_NAME = /^glose-debug-[\w-]+\.zip$/u;

const fromGlose = (event: Electron.IpcMainInvokeEvent, appOrigin: string) => {
  const url = event.senderFrame?.url;
  return url !== undefined && URL.canParse(url) && new URL(url).origin === appOrigin;
};

const isReport = (file: unknown): file is string =>
  typeof file === "string" &&
  NodePath.isAbsolute(file) &&
  REPORT_NAME.test(NodePath.basename(file)) &&
  NodePath.basename(NodePath.dirname(file)) === "debug-reports" &&
  NodeFS.existsSync(file);

export const answer = (appOrigin: string) => {
  Electron.ipcMain.handle(DESKTOP_IPC.debugCapture, async (event) => {
    if (!fromGlose(event, appOrigin)) throw new Error("Not from the Glose window.");
    const image = await event.sender.capturePage();
    if (image.isEmpty()) return null;
    const wide = image.getSize().width > WIDEST_SCREENSHOT;
    const shown = wide ? image.resize({ width: WIDEST_SCREENSHOT, quality: "good" }) : image;
    return shown.toPNG().toString("base64");
  });
  Electron.ipcMain.handle(DESKTOP_IPC.debugShowInFolder, (event, file: unknown) => {
    if (!fromGlose(event, appOrigin)) throw new Error("Not from the Glose window.");
    if (isReport(file)) Electron.shell.showItemInFolder(file);
  });
};
