import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { countOption, generateVault } from "./generate-vault.ts";

const root = NodePath.resolve(import.meta.dirname, "..");
const nodes = countOption(
  process.argv,
  "--nodes",
  process.argv.includes("--large") ? 10_000 : null,
);
const demoDir = NodePath.join(NodeOS.tmpdir(), nodes === null ? "glose-demo" : "glose-demo-large");
const vaultFolder = NodePath.join(demoDir, "Vault");
const dataDir = NodePath.join(demoDir, "app-data");

const keep = process.argv.includes("--keep") && NodeFS.existsSync(vaultFolder);
if (!keep) {
  NodeFS.rmSync(vaultFolder, { recursive: true, force: true });
  NodeFS.cpSync(NodePath.join(root, "demo", "Vault"), vaultFolder, { recursive: true });
  const written = NodeFS.readdirSync(vaultFolder).filter((entry) => entry.endsWith(".md")).length;
  if (nodes !== null && nodes > written) {
    const made = generateVault(vaultFolder, { nodes: nodes - written });
    console.log(
      `Generated ${made.sources} Sources, ${made.notes} Notes, ${made.people} People and ${made.passages} Passages`,
    );
  }
  NodeFS.mkdirSync(NodePath.join(vaultFolder, ".glose"), { recursive: true });
  NodeFS.writeFileSync(NodePath.join(vaultFolder, ".glose", "settings.json"), "{}");
}

const settingsFile = NodePath.join(dataDir, "settings.json");
let language: unknown = null;
try {
  const settings: unknown = JSON.parse(NodeFS.readFileSync(settingsFile, "utf8"));
  language =
    typeof settings === "object" && settings !== null && "language" in settings
      ? (settings.language ?? null)
      : null;
} catch {
  language = null;
}
NodeFS.mkdirSync(dataDir, { recursive: true });
NodeFS.writeFileSync(settingsFile, JSON.stringify({ language, vaultFolder }));

console.log(`Demo Vault: ${vaultFolder}${keep ? " (kept from the last start)" : ""}`);

const script = process.argv.includes("--desktop") ? "dev:desktop" : "dev";
// oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- Windows needs a shell to run pnpm.cmd; the arguments are constants.
// nosemgrep: spawn-shell-true
const child = NodeChildProcess.spawn("pnpm", ["run", script], {
  cwd: root,
  env: { ...process.env, GLOSE_DATA_DIR: dataDir },
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("exit", (code, signal) => {
  if (signal !== null) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
