import { COURSE_VIDEO_PATH, RPC_PATH } from "@glose/contracts";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import * as NodeChildProcess from "node:child_process";

import { PAINT_SCRIPT } from "./src/theme/paint.ts";

const git = (...args: ReadonlyArray<string>) => {
  try {
    return NodeChildProcess.execFileSync("git", args, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

const commit = git("rev-parse", "--short=10", "HEAD");
process.env["VITE_GLOSE_BUILD"] =
  commit === "" ? "unknown" : `${commit}${git("status", "--porcelain") === "" ? "" : "-dirty"}`;

const server = `http://127.0.0.1:${process.env["GLOSE_PORT"] ?? "4310"}`;

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react({ compiler: true }),
    {
      name: "glose-paint-appearance",
      transformIndexHtml: () => [
        { tag: "script", children: PAINT_SCRIPT, injectTo: "head-prepend" },
      ],
    },
  ],
  server: {
    port: Number(process.env["PORT"] ?? 5183),
    strictPort: true,
    proxy: { [RPC_PATH]: server, [COURSE_VIDEO_PATH]: server },
  },
});
