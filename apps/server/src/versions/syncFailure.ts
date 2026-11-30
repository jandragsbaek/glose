import type { SyncFailureCause, SyncStep } from "@glose/contracts";

const MAX_MESSAGE = 4000;

const HIDDEN = "[hidden]";

export const cleanGitMessage = (text: string, homeDir: string) => {
  let clean = text
    .replaceAll(/\u001B\[[0-9;?]*[A-Za-z]/gu, "")
    .replaceAll(/\r\n?/gu, "\n")
    .replaceAll(/[\u0000-\u0008\u000B-\u001F\u007F]/gu, "")
    .replaceAll(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/giu, "$1")
    .replaceAll(/(authorization:[ \t]*)[^\n]*/giu, `$1${HIDDEN}`)
    .replaceAll(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/gu, HIDDEN);
  if (homeDir.length > 1) {
    for (const home of new Set([homeDir, homeDir.replaceAll("\\", "/")])) {
      clean = clean.replaceAll(home, "~");
    }
  }
  clean = clean
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
  return clean.length > MAX_MESSAGE ? `…${clean.slice(-MAX_MESSAGE)}` : clean;
};

const CAUSES: ReadonlyArray<readonly [SyncFailureCause, RegExp]> = [
  ["busy", /index\.lock|another git process seems to be running|unable to create '[^']*\.lock'/iu],
  [
    "too-large",
    /file size limit|large files detected|\bGH001\b|returned error: 413|pack exceeds maximum allowed size|exceeds the maximum/iu,
  ],
  [
    "stuck",
    /already a rebase-(?:merge|apply) directory|rebase in progress|you have unmerged paths|MERGE_HEAD exists|not concluded your merge/iu,
  ],
  [
    "sign-in",
    /authentication failed|invalid username or (?:password|token)|could not read (?:username|password)|terminal prompts disabled|permission denied \(publickey|host key verification failed|returned error: 401|bad credentials/iu,
  ],
  [
    "not-found",
    /repository not found|repository '[^']*' not found|does not appear to be a git repository|returned error: 404/iu,
  ],
  [
    "denied",
    /returned error: 403|permission to \S+ denied|write access to repository not granted|access denied|access rights/iu,
  ],
  [
    "rejected",
    /\[(?:remote )?rejected\]|non-fast-forward|fetch first|protected branch|pre-receive hook declined|\bGH006\b|failed to push some refs/iu,
  ],
  [
    "offline",
    /could not resolve host|could not resolve hostname|temporary failure in name resolution|failed to connect|couldn't connect to server|connection (?:timed out|refused|reset)|network is unreachable|no route to host|operation timed out|ssl_connect|connection closed by remote host|unable to access/iu,
  ],
];

const LARGE_FILE = /File (.+?) is [\d.]+ ?[KMG]B; this exceeds/iu;

export interface Classified {
  readonly cause: SyncFailureCause;
  readonly file: string | null;
}

export const classify = (message: string, timedOut: boolean): Classified => {
  if (timedOut) return { cause: "timed-out", file: null };
  const cause = CAUSES.find(([, pattern]) => pattern.test(message))?.[0] ?? "other";
  const file = cause === "too-large" ? (LARGE_FILE.exec(message)?.[1] ?? null) : null;
  return { cause, file };
};

export interface ReportFacts {
  readonly cause: SyncFailureCause;
  readonly step: SyncStep;
  readonly at: number;
  readonly remoteUrl: string | null;
  readonly syncedAt: number | null;
  readonly gitVersion: string | null;
  readonly system: string;
  readonly gitMessage: string;
}

export const reportOf = (facts: ReportFacts) =>
  [
    "Glose could not sync the Vault.",
    `Cause: ${facts.cause}`,
    `Step: ${facts.step}`,
    `Remote: ${facts.remoteUrl ?? "none"}`,
    `Tried: ${new Date(facts.at).toISOString()}`,
    `Last synced: ${facts.syncedAt === null ? "not since Glose started" : new Date(facts.syncedAt).toISOString()}`,
    `Git: ${facts.gitVersion ?? "unknown"}`,
    `System: ${facts.system}`,
    "",
    "What git said:",
    facts.gitMessage === "" ? "(nothing)" : facts.gitMessage,
  ].join("\n");
