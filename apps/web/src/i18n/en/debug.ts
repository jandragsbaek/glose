import { numbers } from "./format.ts";

export const debugMessages = {
  debug: {
    section: "Debug",
    title: "Debug mode",
    record: "Record debug details",
    recordLead:
      "Glose keeps the last 50 pages, clicks and errors in memory, never what you type. A debug report saves them with what is on the screen now.",
    ways: "Save a report from the status bar, or with",
    share:
      "A report holds a picture of the window and the text on the screen. Read it before you send it to someone.",
    kept: (reports: number, days: number) =>
      `Glose keeps the newest ${numbers.format(reports)} reports for ${numbers.format(days)} days.`,
    save: "Debug report",
    saveTitle: (keys: string) => `Save a debug report (${keys})`,
    saving: "Saving report…",
    saved: "Debug report saved",
    file: "File",
    handOver: "Send this file with a few words on what went wrong.",
    showInFolder: "Show in folder",
    copyPath: "Copy path",
    copied: "Copied",
    notSaved: "Report not saved",
    downloaded:
      "Glose could not save the report on this computer. The browser downloaded it instead.",
    off: "Debug mode is off. Turn it on in Settings, under Debug.",
  },
};
