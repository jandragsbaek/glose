import type { DebugReport } from "@glose/contracts";
import * as NodeZlib from "node:zlib";

export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  NodeZlib.deflateSync("pixels"),
]);

export const report = (homeDir: string, change: Partial<DebugReport> = {}): DebugReport => ({
  capturedAt: "2026-12-15T10:22:03.123Z",
  build: "abc1234",
  client: "desktop",
  userAgent: "Glose test",
  language: "en",
  theme: "lapis",
  mode: "system",
  appearance: "dark",
  viewport: { width: 1440, height: 900, pixelRatio: 2 },
  address: "/sources/Deep%20Work?settings=debug",
  routes: [{ id: "/sources/$sourceId", params: { sourceId: "Deep Work" } }],
  settingsPage: "debug",
  dialogs: ["Settings"],
  focus: 'button "Save"',
  events: [
    { at: "2026-12-15T10:22:01.000Z", kind: "click", detail: 'button "Continue"' },
    { at: "2026-12-15T10:22:02.000Z", kind: "rpc", detail: "sources.get failed: StorageError" },
  ],
  outline: `main\n  heading 1 "Deep Work"\n  alert "Could not read ${homeDir}/Glose/x.md"`,
  screenshot: PNG.toString("base64"),
  ...change,
});
