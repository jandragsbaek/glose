import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const root = NodePath.resolve(import.meta.dirname, "..");
const buildDir = NodePath.join(root, "apps", "desktop", "build");
const fullIcon = NodePath.join(root, "assets", "icon.svg");
const smallIcon = NodePath.join(root, "assets", "icon-small.svg");

const LARGEST_SIZE_FOR_SMALL_CUT = 32;
const MAC_TILE_SHARE_OF_CANVAS = 824 / 1024;

type Render = { readonly size: number; readonly mac: boolean };

const findChrome = (): string => {
  const given = process.argv[2] ?? process.env["GLOSE_CHROME"];
  if (given !== undefined) {
    return given;
  }
  const cache = NodePath.join(NodeOS.homedir(), ".cache", "ms-playwright");
  const shells = NodeFS.existsSync(cache)
    ? NodeFS.readdirSync(cache)
        .filter((entry) => entry.startsWith("chromium_headless_shell-"))
        .toSorted()
    : [];
  const newest = shells.at(-1);
  if (newest === undefined) {
    throw new Error("No Chromium found. Pass the path of a Chromium binary.");
  }
  const dir = NodePath.join(cache, newest);
  const platformDir = NodeFS.readdirSync(dir).find((entry) => entry.startsWith("chrome-"));
  if (platformDir === undefined) {
    throw new Error(`No chrome-headless-shell inside ${dir}.`);
  }
  return NodePath.join(dir, platformDir, "chrome-headless-shell");
};

const pageFor = ({ size, mac }: Render): string => {
  const svg = size <= LARGEST_SIZE_FOR_SMALL_CUT ? smallIcon : fullIcon;
  const tile = mac ? Math.round(size * MAC_TILE_SHARE_OF_CANVAS) : size;
  const shadow = mac
    ? `filter: drop-shadow(0 ${size * 0.01}px ${size * 0.02}px rgb(0 0 0 / 30%));`
    : "";
  // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- a build script; the values are numbers and our own SVG.
  // nosemgrep: html-in-template-string
  return `<!doctype html><html><head><style>
html, body { margin: 0; background: transparent; }
body { width: ${size}px; height: ${size}px; display: grid; place-items: center; }
img { width: ${tile}px; height: ${tile}px; ${shadow} }
</style></head><body><img src="${NodeURL.pathToFileURL(svg).href}"></body></html>`;
};

const pngSize = (png: Buffer): number => {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== height) {
    throw new Error(`A render came out ${width} by ${height}.`);
  }
  return width;
};

const render = (chrome: string, work: string, request: Render): Buffer => {
  const name = `${request.mac ? "mac" : "flat"}-${request.size}`;
  const page = NodePath.join(work, `${name}.html`);
  const png = NodePath.join(work, `${name}.png`);
  NodeFS.writeFileSync(page, pageFor(request));
  NodeChildProcess.execFileSync(
    chrome,
    [
      "--headless",
      "--no-sandbox",
      "--hide-scrollbars",
      "--default-background-color=00000000",
      `--window-size=${request.size},${request.size}`,
      `--screenshot=${png}`,
      NodeURL.pathToFileURL(page).href,
    ],
    { stdio: "ignore" },
  );
  const out = NodeFS.readFileSync(png);
  if (pngSize(out) !== request.size) {
    throw new Error(`${name} came out ${pngSize(out)} pixels wide.`);
  }
  return out;
};

const packIcns = (images: ReadonlyArray<readonly [string, Buffer]>): Buffer => {
  const entries = images.map(([type, png]) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, "ascii");
    head.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([head, png]);
  });
  const head = Buffer.alloc(8);
  head.write("icns", 0, "ascii");
  head.writeUInt32BE(8 + entries.reduce((sum, entry) => sum + entry.length, 0), 4);
  return Buffer.concat([head, ...entries]);
};

const packIco = (images: ReadonlyArray<Buffer>): Buffer => {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map((png) => {
    const size = pngSize(png);
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images]);
};

const chrome = findChrome();
const work = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "glose-icons-"));
const mac = (size: number) => render(chrome, work, { size, mac: true });
const flat = (size: number) => render(chrome, work, { size, mac: false });

NodeFS.mkdirSync(buildDir, { recursive: true });
NodeFS.writeFileSync(
  NodePath.join(buildDir, "icon.icns"),
  packIcns([
    ["icp4", mac(16)],
    ["icp5", mac(32)],
    ["ic11", mac(32)],
    ["icp6", mac(64)],
    ["ic12", mac(64)],
    ["ic07", mac(128)],
    ["ic08", mac(256)],
    ["ic13", mac(256)],
    ["ic09", mac(512)],
    ["ic14", mac(512)],
    ["ic10", mac(1024)],
  ]),
);
NodeFS.writeFileSync(
  NodePath.join(buildDir, "icon.ico"),
  packIco([16, 24, 32, 48, 64, 128, 256].map(flat)),
);
NodeFS.writeFileSync(NodePath.join(buildDir, "icon.png"), flat(512));
NodeFS.copyFileSync(smallIcon, NodePath.join(root, "apps", "web", "public", "favicon.svg"));
NodeFS.rmSync(work, { recursive: true, force: true });
console.log(`Wrote icon.icns, icon.ico and icon.png to ${buildDir}, and the web favicon.`);
