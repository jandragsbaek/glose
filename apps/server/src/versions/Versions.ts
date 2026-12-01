import {
  type BackUpToGitHub,
  type EndDay,
  RemoteRefused,
  type SetRemote,
  type SyncNowResult,
  type VersionsStatus,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as ServerConfig from "../config.ts";
import { GitHub } from "../github/GitHub.ts";
import * as Settings from "../settings/Settings.ts";
import { Git } from "./Git.ts";
import {
  type Activity,
  branchOf,
  count,
  fingerprintOf,
  hasCommits,
  identity,
  output,
  remoteBranchOf,
  remoteOf,
  type Repo,
  succeeds,
  unpushedOf,
  withoutPassword,
} from "./repository.ts";
import { at, failureOf, isRejectedPush, STUCK, unfinished } from "./syncSteps.ts";

export class Versions extends Context.Service<
  Versions,
  {
    readonly status: Stream.Stream<VersionsStatus>;
    readonly tick: Effect.Effect<void>;
    readonly endDay: (input: EndDay) => Effect.Effect<void>;
    readonly close: Effect.Effect<void>;
    readonly switchTo: (folder: string) => Effect.Effect<void>;
    readonly backUpToGitHub: (input: BackUpToGitHub) => Effect.Effect<void, RemoteRefused>;
    readonly setRemote: (input: SetRemote) => Effect.Effect<void, RemoteRefused>;
    readonly removeRemote: Effect.Effect<void>;
    readonly syncNow: Effect.Effect<SyncNowResult>;
  }
>()("glose/versions/Versions") {}

export const TICK = "30 seconds";
export const QUIET_MS = 5 * 60 * 1000;
const NETWORK_TIMEOUT_MS = 2 * 60 * 1000;

const AUTO_SAVE = "Auto-save";
const END_OF_DAY = "End of day";
const LISTED_FILES = 20;

const GITIGNORE = [
  "# Written by Glose when it started versioning this Vault. Edit freely.",
  "*.glose-tmp",
  ".DS_Store",
  "Thumbs.db",
  "desktop.ini",
  ".obsidian/workspace*.json",
  ".trash/",
  "/Course videos/",
  "",
].join("\n");

const COMMIT_CONFIG = ["-c", "commit.gpgsign=false"];

interface SaveRequest {
  readonly summary: string | null;
  readonly always: boolean;
}

interface Network {
  readonly timeoutMs: number;
  readonly config: Readonly<Record<string, string>>;
}

interface SyncTarget {
  readonly folder: string;
  readonly remote: string;
  readonly remoteBranch: string;
  readonly network: Network;
}

const OFF_NO_VAULT: VersionsStatus = { _tag: "Off", reason: "no-vault" };

const AUTO: SaveRequest = { summary: null, always: false };

const REMOTE_NAME = "origin";

const autoMessage = (files: ReadonlyArray<string>) => {
  const listed = files.slice(0, LISTED_FILES).map((file) => `- ${file}`);
  const more = files.length - listed.length;
  return [
    `${AUTO_SAVE}: ${files.length} ${files.length === 1 ? "file" : "files"}`,
    "",
    ...listed,
    ...(more > 0 ? [`- and ${more} more`] : []),
  ].join("\n");
};

const publish = Effect.fn("Versions.publish")(function* (repo: Repo, folder: string) {
  const { state } = repo;
  const branch = yield* branchOf(repo, folder);
  const remote = yield* remoteOf(repo, folder, branch);
  const remoteBranch = branch === null ? null : yield* remoteBranchOf(repo, folder, branch);
  const time = yield* output(repo, folder, ["log", "-1", "--format=%ct"]);
  const url =
    remote === null
      ? null
      : yield* output(repo, folder, ["config", "--get", `remote.${remote}.url`]);
  yield* SubscriptionRef.set(repo.status, {
    _tag: "On",
    savedAt: time === null || time === "" ? null : Number(time) * 1000,
    unsaved: state.fingerprint !== "",
    activity: state.activity,
    remote,
    remoteUrl: url === null ? null : withoutPassword(url),
    unpushed: yield* unpushedOf(repo, folder, { remote, remoteBranch }),
    syncedAt: state.syncedAt,
    problem: state.problem,
    syncFailure: state.problem === "sync-failed" ? state.syncFailure : null,
  });
});

const networkOptions = ({ github }: Repo) =>
  github.gitConfig.pipe(
    Effect.map((config): Network => ({ timeoutMs: NETWORK_TIMEOUT_MS, config })),
  );

const setActivity = (repo: Repo, folder: string, next: Activity) =>
  Effect.suspend(() => {
    repo.state.activity = next;
    return publish(repo, folder);
  });

const commitAll = Effect.fnUntraced(function* (
  repo: Repo,
  folder: string,
  { summary, always }: SaveRequest,
) {
  if ((yield* unfinished(repo, folder)) !== null) return;
  yield* repo.git.run(folder, ["add", "--all"]);
  const files = (yield* repo.git.run(folder, ["diff", "--cached", "--name-only", "-z"]))
    .split("\0")
    .filter(Boolean);
  if (files.length === 0 && !always) return;
  const message = summary ?? autoMessage(files);
  yield* repo.git.run(folder, [
    ...COMMIT_CONFIG,
    ...(yield* identity(repo, folder)),
    "commit",
    "--quiet",
    "--no-verify",
    ...(always ? ["--allow-empty"] : []),
    "-m",
    message,
  ]);
});

const save = Effect.fn("Versions.save")(function* (
  repo: Repo,
  folder: string,
  request: SaveRequest,
) {
  const { state } = repo;
  yield* setActivity(repo, folder, "saving");
  const result = yield* commitAll(repo, folder, request).pipe(Effect.result);
  if (result._tag === "Failure") {
    yield* Effect.logWarning("Glose could not make a Version", result.failure);
    state.problem = "save-failed";
  } else if (state.problem === "save-failed") {
    state.problem = null;
  }
  state.fingerprint = yield* fingerprintOf(repo, folder).pipe(
    Effect.orElseSucceed(() => state.fingerprint),
  );
  yield* setActivity(repo, folder, "idle");
  return result._tag === "Success";
});

const rebaseOnto = Effect.fnUntraced(function* (repo: Repo, folder: string, ref: string) {
  if ((yield* repo.git.run(folder, ["status", "--porcelain"])) !== "") return "later" as const;
  const rebased = yield* repo.git
    .run(folder, [
      ...COMMIT_CONFIG,
      ...(yield* identity(repo, folder)),
      "rebase",
      "--quiet",
      "--no-autostash",
      ref,
    ])
    .pipe(Effect.result);
  if (rebased._tag === "Failure") {
    yield* repo.git.run(folder, ["rebase", "--abort"]).pipe(Effect.ignore);
    return "conflict" as const;
  }
  return null;
});

const catchUp = Effect.fnUntraced(function* (repo: Repo, folder: string, ref: string) {
  if (yield* hasCommits(repo, folder)) return yield* rebaseOnto(repo, folder, ref);
  yield* repo.git.run(folder, ["reset", "--quiet", ref]);
  return null;
});

const exchange = Effect.fnUntraced(function* (
  repo: Repo,
  { folder, remote, remoteBranch, network }: SyncTarget,
) {
  yield* at("fetch")(repo.git.run(folder, ["fetch", "--quiet", remote], network));
  const ref = `refs/remotes/${remote}/${remoteBranch}`;
  const remoteHasBranch = yield* succeeds(repo, folder, ["rev-parse", "--verify", "-q", ref]);
  if (remoteHasBranch && (yield* count(repo, folder, `HEAD..${ref}`)) > 0) {
    const held = yield* at("check")(catchUp(repo, folder, ref));
    if (held !== null) return held;
  }
  if ((yield* unpushedOf(repo, folder, { remote, remoteBranch })) > 0) {
    yield* at("push")(
      repo.git.run(
        folder,
        ["push", "--quiet", "--set-upstream", remote, `HEAD:refs/heads/${remoteBranch}`],
        network,
      ),
    );
  }
  return null;
});

const sync = Effect.fn("Versions.sync")(function* (repo: Repo, folder: string) {
  const { state } = repo;
  const branch = yield* branchOf(repo, folder);
  const remote = yield* remoteOf(repo, folder, branch);
  if (remote === null) return undefined;
  const stuck = yield* unfinished(repo, folder);
  if (branch === null && stuck === null) return undefined;
  yield* setActivity(repo, folder, "syncing");
  const network = yield* networkOptions(repo);
  const attempt =
    stuck !== null || branch === null
      ? Effect.fail(stuck ?? STUCK)
      : Effect.flatMap(remoteBranchOf(repo, folder, branch), (remoteBranch) =>
          exchange(repo, { folder, remote, remoteBranch, network }),
        );
  const outcome = yield* attempt.pipe(
    Effect.catchIf(isRejectedPush, () => attempt),
    Effect.catch((failed) =>
      failureOf({ repo, folder, remote }, failed).pipe(
        Effect.tap((failure) =>
          Effect.logWarning("Glose could not sync its Versions", {
            cause: failure.cause,
            step: failure.step,
            gitMessage: failure.gitMessage,
          }),
        ),
        Effect.map((failure) => {
          state.syncFailure = failure;
          return "sync-failed" as const;
        }),
      ),
    ),
  );
  if (outcome === null) state.syncedAt = yield* Clock.currentTimeMillis;
  if (outcome !== "later" && (state.problem !== "save-failed" || outcome !== null)) {
    state.problem = outcome;
  }
  state.fingerprint = yield* fingerprintOf(repo, folder).pipe(
    Effect.orElseSucceed(() => state.fingerprint),
  );
  yield* setActivity(repo, folder, "idle");
  return outcome;
});

const SYNC_NOW: Record<"later" | "conflict" | "sync-failed", SyncNowResult> = {
  later: "later",
  conflict: "conflict",
  "sync-failed": "failed",
};

const open = Effect.fn("Versions.open")(function* (repo: Repo, folder: string) {
  const { state, status, fs, path } = repo;
  state.fingerprint = "";
  state.syncedAt = null;
  state.problem = null;
  state.syncFailure = null;
  state.activity = "idle";
  if (!(yield* succeeds(repo, repo.homeDir, ["--version"]))) {
    yield* SubscriptionRef.set(status, { _tag: "Off", reason: "no-git" });
    return false;
  }
  const top = yield* output(repo, folder, ["rev-parse", "--show-cdup"]);
  if (top === null) {
    const started = yield* succeeds(repo, folder, ["init", "--quiet", "--initial-branch=main"]);
    if (!started) {
      yield* SubscriptionRef.set(status, { _tag: "Off", reason: "failed" });
      return false;
    }
    const ignore = path.join(folder, ".gitignore");
    if (!(yield* fs.exists(ignore).pipe(Effect.orElseSucceed(() => true)))) {
      yield* fs.writeFileString(ignore, GITIGNORE).pipe(Effect.ignore);
    }
  } else if (top !== "") {
    yield* SubscriptionRef.set(status, { _tag: "Off", reason: "other-repository" });
    return false;
  }
  return true;
});

const connectRemote = Effect.fn("Versions.connectRemote")(function* (repo: Repo, url: string) {
  const { git, state } = repo;
  if (state.opened === null || !state.opened.usable) {
    return yield* new RemoteRefused({ reason: "versions-off" });
  }
  const folder = state.opened.folder;
  const branch = (yield* branchOf(repo, folder)) ?? "main";
  const network = yield* networkOptions(repo);
  const heads = yield* git.run(folder, ["ls-remote", "--heads", url], network).pipe(
    Effect.tapError((error) => Effect.logWarning("Glose could not reach the remote", error)),
    Effect.mapError(() => new RemoteRefused({ reason: "unreachable" })),
  );
  if (heads.trim() !== "" && (yield* hasCommits(repo, folder))) {
    yield* git.run(folder, ["fetch", "--quiet", url, `refs/heads/${branch}`], network).pipe(
      Effect.flatMap(() => git.run(folder, ["merge-base", "HEAD", "FETCH_HEAD"])),
      Effect.mapError(() => new RemoteRefused({ reason: "other-vault" })),
    );
  }
  const name = (yield* remoteOf(repo, folder, branch)) ?? REMOTE_NAME;
  yield* git.run(folder, ["remote", "remove", name]).pipe(Effect.ignore);
  yield* git.run(folder, ["remote", "add", name, url]).pipe(
    Effect.tapError((error) => Effect.logWarning("Glose could not add the remote", error)),
    Effect.mapError(() => new RemoteRefused({ reason: "unreachable" })),
  );
  state.problem = state.problem === "save-failed" ? state.problem : null;
  state.syncedAt = null;
  if ((yield* sync(repo, folder)) === "sync-failed") {
    yield* git.run(folder, ["remote", "remove", name]).pipe(Effect.ignore);
    state.problem = null;
    yield* publish(repo, folder);
    return yield* new RemoteRefused({ reason: "unreachable" });
  }
  return undefined;
});

const tick = Effect.fnUntraced(function* (repo: Repo) {
  const { state } = repo;
  const folder = yield* repo.vaultFolder;
  if (folder === null) {
    state.opened = null;
    yield* SubscriptionRef.set(repo.status, OFF_NO_VAULT);
    return;
  }
  if (state.opened?.folder !== folder) {
    const usable = yield* open(repo, folder);
    state.opened = { folder, usable };
    if (!usable) return;
    yield* save(repo, folder, AUTO);
    yield* sync(repo, folder);
    return;
  }
  if (!state.opened.usable) return;
  const now = yield* Clock.currentTimeMillis;
  const next = yield* fingerprintOf(repo, folder).pipe(
    Effect.orElseSucceed(() => state.fingerprint),
  );
  if (next !== state.fingerprint) {
    state.fingerprint = next;
    state.changedAt = now;
    yield* publish(repo, folder);
    return;
  }
  if (next !== "" && now - state.changedAt >= QUIET_MS) {
    if (yield* save(repo, folder, AUTO)) yield* sync(repo, folder);
  }
});

const closeVault = (repo: Repo) =>
  Effect.suspend(() =>
    repo.state.opened?.usable === true
      ? save(repo, repo.state.opened.folder, AUTO).pipe(Effect.asVoid)
      : Effect.void,
  );

const makeRepo = Effect.gen(function* () {
  const settings = yield* Settings.Settings;
  const repo: Repo = {
    git: yield* Git,
    github: yield* GitHub,
    fs: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
    homeDir: (yield* ServerConfig.ServerConfig).homeDir,
    vaultFolder: settings.get.pipe(
      Effect.map((view) => view.settings.vaultFolder),
      Effect.orElseSucceed(() => null),
    ),
    status: yield* SubscriptionRef.make<VersionsStatus>(OFF_NO_VAULT),
    state: {
      opened: null,
      fingerprint: "",
      changedAt: 0,
      syncedAt: null,
      problem: null,
      syncFailure: null,
      activity: "idle",
    },
  };
  return repo;
});

export const make = Effect.gen(function* () {
  const repo = yield* makeRepo;
  const { state } = repo;
  const lock = yield* Semaphore.make(1);
  const locked = <A, E, R>(effect: Effect.Effect<A, E, R>) => lock.withPermit(effect);

  return Versions.of({
    status: SubscriptionRef.changes(repo.status),
    tick: tick(repo).pipe(locked, Effect.withSpan("Versions.tick")),
    endDay: Effect.fn("Versions.endDay")(function* ({ summary }) {
      if (state.opened === null || !state.opened.usable) return;
      const line = summary.replaceAll(/\s+/gu, " ").trim();
      yield* save(repo, state.opened.folder, {
        summary: line === "" ? END_OF_DAY : line,
        always: true,
      });
      yield* sync(repo, state.opened.folder);
    }, locked),
    backUpToGitHub: Effect.fn("Versions.backUpToGitHub")(function* ({ name }) {
      if (state.opened === null || !state.opened.usable) {
        return yield* new RemoteRefused({ reason: "versions-off" });
      }
      return yield* connectRemote(repo, yield* repo.github.repository(name));
    }, locked),
    setRemote: Effect.fn("Versions.setRemote")(function* ({ url }) {
      yield* connectRemote(repo, url);
    }, locked),
    removeRemote: Effect.fn("Versions.removeRemote")(function* () {
      if (state.opened === null || !state.opened.usable) return;
      const folder = state.opened.folder;
      const branch = yield* branchOf(repo, folder);
      const name = branch === null ? null : yield* remoteOf(repo, folder, branch);
      if (name !== null) {
        yield* repo.git.run(folder, ["remote", "remove", name]).pipe(Effect.ignore);
      }
      if (state.problem !== "save-failed") state.problem = null;
      state.syncedAt = null;
      yield* publish(repo, folder);
    }, locked)(),
    syncNow: Effect.fn("Versions.syncNow")(function* () {
      if (state.opened === null || !state.opened.usable) return "off" as const;
      const folder = state.opened.folder;
      const changes = yield* fingerprintOf(repo, folder).pipe(Effect.orElseSucceed(() => "?"));
      if (changes !== "" && !(yield* save(repo, folder, AUTO))) return "failed" as const;
      const outcome = yield* sync(repo, folder);
      if (outcome === undefined) return "no-remote" as const;
      return outcome === null ? ("synced" as const) : SYNC_NOW[outcome];
    }, locked)(),
    close: closeVault(repo).pipe(locked, Effect.withSpan("Versions.close")),
    switchTo: Effect.fn("Versions.switchTo")(function* (target: string) {
      const left = yield* repo.vaultFolder;
      for (const folder of left === null ? [target] : [left, target]) {
        if (state.opened?.folder !== folder) {
          state.opened = { folder, usable: yield* open(repo, folder) };
        }
        if (state.opened.usable && (yield* save(repo, folder, AUTO))) yield* sync(repo, folder);
      }
    }, locked),
  });
});

export const layer = Layer.effect(Versions, make);

export const layerRunner = Layer.effectDiscard(
  Effect.gen(function* () {
    const versions = yield* Versions;
    const github = yield* GitHub;
    yield* versions.tick.pipe(Effect.repeat(Schedule.spaced(TICK)), Effect.forkScoped);
    yield* github.status.pipe(
      Stream.map((status) => status._tag),
      Stream.changes,
      Stream.drop(1),
      Stream.filter((tag) => tag === "Connected"),
      Stream.runForEach(() => versions.syncNow),
      Effect.forkScoped,
    );
    yield* Effect.addFinalizer(() =>
      versions.close.pipe(Effect.timeout("4 seconds"), Effect.ignore),
    );
  }),
);
