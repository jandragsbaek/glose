import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeChildProcess from "node:child_process";

export class GitFailed extends Data.TaggedError("GitFailed")<{
  readonly args: ReadonlyArray<string>;
  readonly code: number | null;
  readonly stderr: string;
  readonly timedOut: boolean;
}> {}

export class GitMissing extends Data.TaggedError("GitMissing") {}

export interface RunOptions {
  readonly timeoutMs?: number;
  readonly config?: Readonly<Record<string, string>>;
}

export class Git extends Context.Service<
  Git,
  {
    readonly run: (
      cwd: string,
      args: ReadonlyArray<string>,
      options?: RunOptions,
    ) => Effect.Effect<string, GitFailed | GitMissing>;
  }
>()("glose/versions/Git") {}

const LOCAL_TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 32 * 1024 * 1024;

const REPOSITORY_VARIABLES = new Set([
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_COMMON_DIR",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
]);

const TRACING_THAT_PRINTS_THE_SIGN_IN = /^GIT_(?:TRACE|CURL_VERBOSE)/u;

export const environment = (
  base: NodeJS.ProcessEnv,
  extra: Readonly<Record<string, string>> = {},
  config: Readonly<Record<string, string>> = {},
): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries({ ...base, ...extra }).filter(
      ([name]) => !REPOSITORY_VARIABLES.has(name) && !TRACING_THAT_PRINTS_THE_SIGN_IN.test(name),
    ),
  );
  const count = Number(env["GIT_CONFIG_COUNT"] ?? 0);
  let index = Number.isNaN(count) ? 0 : count;
  for (const [key, value] of Object.entries(config)) {
    env[`GIT_CONFIG_KEY_${index}`] = key;
    env[`GIT_CONFIG_VALUE_${index}`] = value;
    index++;
  }
  if (index > 0) env["GIT_CONFIG_COUNT"] = String(index);
  env["GIT_TERMINAL_PROMPT"] = "0";
  env["LANGUAGE"] = "en";
  env["GIT_OPTIONAL_LOCKS"] = "0";
  return env;
};

export const make = (extraEnv: Readonly<Record<string, string>> = {}) =>
  Git.of({
    run: (cwd, args, options) =>
      Effect.callback<string, GitFailed | GitMissing>((resume, signal) => {
        NodeChildProcess.execFile(
          "git",
          [...args],
          {
            cwd,
            env: environment(process.env, extraEnv, options?.config),
            signal,
            timeout: options?.timeoutMs ?? LOCAL_TIMEOUT_MS,
            maxBuffer: MAX_OUTPUT,
            windowsHide: true,
            encoding: "utf8",
          },
          (error, stdout, stderr) => {
            if (error === null) {
              resume(Effect.succeed(stdout));
              return;
            }
            if (error.code === "ENOENT") {
              resume(Effect.fail(new GitMissing()));
              return;
            }
            const code = typeof error.code === "number" ? error.code : null;
            const timedOut = error.killed === true && code === null;
            resume(
              Effect.fail(
                new GitFailed({
                  args,
                  code,
                  stderr:
                    stderr === ""
                      ? `git stopped without a message (exit ${code ?? "none"})`
                      : stderr,
                  timedOut,
                }),
              ),
            );
          },
        );
      }),
  });

export const layer = Layer.succeed(Git, make());

export const layerTest = (globalConfig: string) =>
  Layer.succeed(Git, make({ GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: "1" }));
