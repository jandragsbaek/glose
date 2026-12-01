import type { SyncFailure, VersionsProblem, VersionsStatus } from "@glose/contracts";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import type * as Path from "effect/Path";
import type * as SubscriptionRef from "effect/SubscriptionRef";
import * as NodeOS from "node:os";

import type { GitHub } from "../github/GitHub.ts";
import type { Git } from "./Git.ts";

export const withoutPassword = (url: string) => {
  if (!/^[Hh][Tt][Tt][Pp][Ss]?:\/\//u.test(url)) return url;
  try {
    const parsed = new URL(url);
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return url;
  }
};

export interface Opened {
  readonly folder: string;
  readonly usable: boolean;
}

export type Activity = "idle" | "saving" | "syncing";

export interface State {
  opened: Opened | null;
  fingerprint: string;
  changedAt: number;
  syncedAt: number | null;
  problem: VersionsProblem | null;
  syncFailure: SyncFailure | null;
  activity: Activity;
}

export interface Repo {
  readonly git: Git["Service"];
  readonly github: GitHub["Service"];
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly homeDir: string;
  readonly vaultFolder: Effect.Effect<string | null>;
  readonly status: SubscriptionRef.SubscriptionRef<VersionsStatus>;
  readonly state: State;
}

export interface Upstream {
  readonly remote: string | null;
  readonly remoteBranch: string | null;
}

const filled = (value: string | null) => value !== null && value !== "";

const orDefault = (value: string, fallback: string) => (value === "" ? fallback : value);

export const succeeds = ({ git }: Repo, cwd: string, args: ReadonlyArray<string>) =>
  git.run(cwd, args).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  );

export const output = ({ git }: Repo, cwd: string, args: ReadonlyArray<string>) =>
  git.run(cwd, args).pipe(
    Effect.map((text) => text.trim()),
    Effect.option,
    Effect.map(Option.getOrNull),
  );

export const branchOf = (repo: Repo, folder: string) =>
  output(repo, folder, ["symbolic-ref", "--short", "HEAD"]);

export const remoteOf = Effect.fn("Versions.remoteOf")(function* (
  repo: Repo,
  folder: string,
  branch: string | null,
) {
  const own =
    branch === null
      ? null
      : yield* output(repo, folder, ["config", "--get", `branch.${branch}.remote`]);
  if (own !== null && own !== "") return own;
  const remotes = (yield* output(repo, folder, ["remote"]))?.split("\n").filter(Boolean) ?? [];
  if (remotes.includes("origin")) return "origin";
  return remotes.length === 1 ? (remotes[0] ?? null) : null;
});

const mergedBranch = (merge: string | null, branch: string) =>
  orDefault(merge?.replace(/^refs\/heads\//u, "") ?? "", branch);

export const remoteBranchOf = (repo: Repo, folder: string, branch: string) =>
  output(repo, folder, ["config", "--get", `branch.${branch}.merge`]).pipe(
    Effect.map((merge) => mergedBranch(merge, branch)),
  );

export const hasCommits = (repo: Repo, folder: string) =>
  succeeds(repo, folder, ["rev-parse", "--verify", "-q", "HEAD"]);

export const count = (repo: Repo, folder: string, range: string) =>
  output(repo, folder, ["rev-list", "--count", range]).pipe(Effect.map((n) => Number(n ?? 0)));

export const unpushedOf = Effect.fn("Versions.unpushedOf")(function* (
  repo: Repo,
  folder: string,
  { remote, remoteBranch }: Upstream,
) {
  if (remote === null || remoteBranch === null || !(yield* hasCommits(repo, folder))) return 0;
  const ref = `refs/remotes/${remote}/${remoteBranch}`;
  return (yield* succeeds(repo, folder, ["rev-parse", "--verify", "-q", ref]))
    ? yield* count(repo, folder, `${ref}..HEAD`)
    : yield* count(repo, folder, "HEAD");
});

export const fingerprintOf = Effect.fn("Versions.fingerprintOf")(function* (
  { git, fs, path }: Repo,
  folder: string,
) {
  const raw = yield* git.run(folder, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
  if (raw === "") return "";
  const entries = raw.split("\0").filter(Boolean);
  const stamps: Array<string> = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] ?? "";
    const file = entry.slice(3);
    if (entry[0] === "R" || entry[0] === "C") i++;
    const info = yield* fs.stat(path.join(folder, file)).pipe(Effect.option);
    stamps.push(
      Option.match(info, {
        onNone: () => `${entry}:gone`,
        onSome: (stat) =>
          `${entry}:${Option.getOrElse(stat.mtime, () => new Date(0)).getTime()}:${stat.size}`,
      }),
    );
  }
  return stamps.join("\n");
});

export const identity = Effect.fn("Versions.identity")(function* (repo: Repo, folder: string) {
  const name = yield* output(repo, folder, ["config", "user.name"]);
  const email = yield* output(repo, folder, ["config", "user.email"]);
  if (filled(name) && filled(email)) return [];
  const user = orDefault(NodeOS.userInfo().username, "glose");
  return [
    ...(filled(name) ? [] : ["-c", `user.name=${user}`]),
    ...(filled(email)
      ? []
      : ["-c", `user.email=${user}@${orDefault(NodeOS.hostname(), "localhost")}`]),
  ];
});
