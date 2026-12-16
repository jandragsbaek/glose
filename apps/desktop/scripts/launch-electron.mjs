import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

const require = NodeModule.createRequire(import.meta.url);
const desktopDir = NodePath.resolve(import.meta.dirname, "..");
const electronDir = NodePath.dirname(require.resolve("electron/package.json"));

if (!NodeFS.existsSync(NodePath.join(electronDir, "path.txt"))) {
  NodeChildProcess.execFileSync(process.execPath, [NodePath.join(electronDir, "install.js")], {
    stdio: "inherit",
  });
}

const isDev = process.argv.includes("--dev");
const electronArgs = process.argv.slice(2).filter((argument) => argument !== "--dev");

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
if (isDev) {
  env.GLOSE_DEV_SERVER_URL ??= `http://localhost:${process.env.PORT ?? "5183"}`;
}

const binaryPath = (resolved) => {
  if (typeof resolved !== "string") throw new TypeError("electron did not resolve to its binary");
  return resolved;
};

const child = NodeChildProcess.spawn(binaryPath(require("electron")), [".", ...electronArgs], {
  cwd: desktopDir,
  env,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal !== null) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
