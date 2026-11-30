import type { SyncFailure, SyncFailureCause, SyncStep } from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as NodeOS from "node:os";

import type { GitFailed, GitMissing } from "./Git.ts";
import { output, type Repo } from "./repository.ts";
import { classify, cleanGitMessage, reportOf } from "./syncFailure.ts";

export class SyncStepFailed extends Data.TaggedError("SyncStepFailed")<{
  readonly step: SyncStep;
  readonly message: string;
  readonly timedOut: boolean;
  readonly cause: SyncFailureCause | null;
}> {}

export const at =
  (step: SyncStep) =>
  <A, R>(effect: Effect.Effect<A, GitFailed | GitMissing, R>) =>
    effect.pipe(
      Effect.mapError(
        (error) =>
          new SyncStepFailed({
            step,
            message: error._tag === "GitMissing" ? "git is not installed" : error.stderr,
            timedOut: error._tag === "GitFailed" && error.timedOut,
            cause: null,
          }),
      ),
    );

const UNFINISHED = [
  "rebase-merge",
  "rebase-apply",
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
];

export const unfinished = Effect.fnUntraced(function* (repo: Repo, folder: string) {
  const gitDir = yield* output(repo, folder, ["rev-parse", "--absolute-git-dir"]);
  if (gitDir === null || gitDir === "") return null;
  for (const name of UNFINISHED) {
    const there = yield* repo.fs
      .exists(repo.path.join(gitDir, name))
      .pipe(Effect.orElseSucceed(() => false));
    if (there) {
      const said = yield* output(repo, folder, ["status"]);
      return new SyncStepFailed({
        step: "check",
        message: (said ?? name).split("\n").slice(0, 8).join("\n"),
        timedOut: false,
        cause: "stuck",
      });
    }
  }
  return null;
});

export const STUCK = new SyncStepFailed({
  step: "check",
  message: "",
  timedOut: false,
  cause: "stuck",
});

export const failureOf = Effect.fnUntraced(function* (
  {
    repo,
    folder,
    remote,
  }: { readonly repo: Repo; readonly folder: string; readonly remote: string },
  failed: SyncStepFailed,
) {
  const message = cleanGitMessage(failed.message, repo.homeDir);
  const { cause, file } =
    failed.cause === null
      ? classify(message, failed.timedOut)
      : { cause: failed.cause, file: null };
  const time = yield* Clock.currentTimeMillis;
  const url = yield* output(repo, folder, ["config", "--get", `remote.${remote}.url`]);
  const report = reportOf({
    cause,
    step: failed.step,
    at: time,
    remoteUrl: url === null ? null : cleanGitMessage(url, repo.homeDir),
    syncedAt: repo.state.syncedAt,
    gitVersion: yield* output(repo, folder, ["--version"]),
    system: `${process.platform} ${NodeOS.release()} (${process.arch})`,
    gitMessage: message,
  });
  return {
    cause,
    step: failed.step,
    at: time,
    file,
    gitMessage: message,
    report,
  } satisfies SyncFailure;
});

export const isRejectedPush = (failed: SyncStepFailed) =>
  failed.step === "push" && classify(failed.message, failed.timedOut).cause === "rejected";
