import type { UpdatesStatus } from "@glose/contracts";
import { DESKTOP_IPC, type DesktopBridge } from "@glose/contracts/desktop";
import * as Electron from "electron";

const bridge: DesktopBridge = {
  appearance: {
    set: (mode, grounds) => Electron.ipcRenderer.invoke(DESKTOP_IPC.appearanceSet, mode, grounds),
  },
  folders: {
    choose: (request) => Electron.ipcRenderer.invoke(DESKTOP_IPC.foldersChoose, request),
  },
  debug: {
    capture: () => Electron.ipcRenderer.invoke(DESKTOP_IPC.debugCapture),
    showInFolder: (file) => Electron.ipcRenderer.invoke(DESKTOP_IPC.debugShowInFolder, file),
  },
  updates: {
    status: () => Electron.ipcRenderer.invoke(DESKTOP_IPC.updatesStatus),
    watch: (listener) => {
      const onChange = (_event: Electron.IpcRendererEvent, status: UpdatesStatus) =>
        listener(status);
      Electron.ipcRenderer.on(DESKTOP_IPC.updatesChanged, onChange);
      return () => {
        Electron.ipcRenderer.removeListener(DESKTOP_IPC.updatesChanged, onChange);
      };
    },
    check: () => Electron.ipcRenderer.invoke(DESKTOP_IPC.updatesCheck),
    download: () => Electron.ipcRenderer.invoke(DESKTOP_IPC.updatesDownload),
    install: () => Electron.ipcRenderer.invoke(DESKTOP_IPC.updatesInstall),
  },
};

Electron.contextBridge.exposeInMainWorld("gloseDesktop", bridge);
