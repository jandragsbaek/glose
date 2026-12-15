import type { DebugEvent, DebugReport } from "@glose/contracts";

export interface ServerFailure {
  readonly at: string;
  readonly method: string | null;
  readonly error: string;
  readonly detail: string;
  readonly count: number;
}

export interface ServerAbout {
  readonly version: string;
  readonly platform: string;
  readonly arch: string;
  readonly node: string;
  readonly osRelease: string;
  readonly vaultFolder: string | null;
  readonly screenshot: boolean;
}

const MOST_ERRORS = 10;

const clock = (iso: string) => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : at.toISOString().slice(11, 23);
};

const fence = (body: string) => {
  const longest = Math.max(2, ...Array.from(body.matchAll(/`+/gu), (run) => run[0].length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}text\n${body}\n${ticks}`;
};

const eventLine = (event: DebugEvent) => `${clock(event.at)} ${event.kind} ${event.detail}`;

const failureTitle = (failure: ServerFailure) =>
  `${clock(failure.at)} ${failure.method ?? "server"} ${failure.error}${
    failure.count > 1 ? ` (×${failure.count})` : ""
  }`;

interface Problem {
  readonly at: string;
  readonly line: string;
}

const problems = (report: DebugReport, failures: ReadonlyArray<ServerFailure>) => {
  const web: ReadonlyArray<Problem> = report.events
    .filter((event) => event.kind === "error" || event.kind === "rpc")
    .map((event) => ({ at: event.at, line: `web ${eventLine(event)}` }));
  const server: ReadonlyArray<Problem> = failures.map((failure) => ({
    at: failure.at,
    line: `server ${failureTitle(failure)}`,
  }));
  return [...web, ...server]
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .slice(-MOST_ERRORS)
    .map((problem) => `- ${problem.line.split("\n")[0]}`);
};

const routeLine = (route: DebugReport["routes"][number]) => {
  const params = Object.entries(route.params);
  return params.length === 0
    ? route.id
    : `${route.id} (${params.map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(", ")})`;
};

const where = (report: DebugReport) => [
  "## Where",
  "",
  `- Address: \`${report.address}\``,
  `- Routes: ${report.routes.length === 0 ? "none" : report.routes.map(routeLine).join(" › ")}`,
  `- Settings page: ${report.settingsPage ?? "closed"}`,
  `- Open dialogs: ${report.dialogs.length === 0 ? "none" : report.dialogs.join("; ")}`,
  `- Focus: ${report.focus ?? "none"}`,
];

const environment = (report: DebugReport, about: ServerAbout) => {
  const { width, height, pixelRatio } = report.viewport;
  return [
    "## Environment",
    "",
    `- Captured: ${report.capturedAt}`,
    `- Glose: ${about.version} (web build ${report.build})`,
    `- App: ${report.client}, ${report.userAgent}`,
    `- Server: ${about.platform} ${about.arch} ${about.osRelease}, Node ${about.node}`,
    `- Interface: ${report.language}, theme ${report.theme}, mode ${report.mode} (${report.appearance})`,
    `- Window: ${width}×${height} at ${pixelRatio}x`,
    `- Vault: ${about.vaultFolder ?? "not chosen"}`,
    `- Screenshot: ${about.screenshot ? "screen.png" : "none (only the desktop app takes one)"}`,
  ];
};

const serverFailures = (failures: ReadonlyArray<ServerFailure>) =>
  failures.length === 0
    ? ["None."]
    : failures.flatMap((failure) => [
        `### ${failureTitle(failure)}`,
        "",
        fence(failure.detail),
        "",
      ]);

export const reportMarkdown = (
  report: DebugReport,
  about: ServerAbout,
  failures: ReadonlyArray<ServerFailure>,
): string => {
  const errors = problems(report, failures);
  return [
    "# Glose debug report",
    "",
    "## What went wrong",
    "",
    "_Write it here, or tell the agent when you hand over this file._",
    "",
    "## Last errors (oldest first)",
    "",
    ...(errors.length === 0 ? ["None recorded."] : errors),
    "",
    ...where(report),
    "",
    ...environment(report, about),
    "",
    "## Events in the app (oldest first)",
    "",
    report.events.length === 0 ? "None recorded." : fence(report.events.map(eventLine).join("\n")),
    "",
    "## Server failures (oldest first)",
    "",
    ...serverFailures(failures),
    "",
    "## Screen outline",
    "",
    fence(report.outline),
    "",
  ].join("\n");
};
