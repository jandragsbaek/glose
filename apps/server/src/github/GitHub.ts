import {
  type GitHubProblem,
  type GitHubRepository,
  type GitHubStatus,
  RemoteRefused,
  StorageError,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import type * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { Browser } from "../chatgpt/Browser.ts";
import * as ServerConfig from "../config.ts";
import { writePrivateFileAtomic } from "../storage.ts";
import { GitHubApi, SCOPE } from "./GitHubApi.ts";

export class GitHub extends Context.Service<
  GitHub,
  {
    readonly status: Stream.Stream<GitHubStatus>;
    readonly connect: Effect.Effect<void>;
    readonly cancel: Effect.Effect<void>;
    readonly disconnect: Effect.Effect<void, StorageError>;
    readonly repository: (name: string) => Effect.Effect<string, RemoteRefused>;
    readonly repositories: Effect.Effect<ReadonlyArray<GitHubRepository>, RemoteRefused>;
    readonly gitConfig: Effect.Effect<Readonly<Record<string, string>>>;
    readonly rest: (request: RestRequest) => Effect.Effect<RestAnswer, RemoteRefused>;
  }
>()("glose/github/GitHub") {}

export interface RestRequest {
  readonly method: "GET" | "PUT";
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

export interface RestAnswer {
  readonly status: number;
  readonly body: unknown;
}

const Saved = Schema.Struct({ login: Schema.String, token: Schema.String });
type Saved = typeof Saved.Type;
const SavedJson = Schema.fromJsonString(Saved);
const decodeSaved = Schema.decodeUnknownEffect(SavedJson);
const encodeSaved = Schema.encodeEffect(SavedJson);

const DeviceCode = Schema.Struct({
  device_code: Schema.String,
  user_code: Schema.String,
  verification_uri: Schema.String,
  expires_in: Schema.Number,
  interval: Schema.Number,
});

const PollAnswer = Schema.Struct({
  access_token: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  interval: Schema.optionalKey(Schema.Number),
});

const decodeDeviceCode = Schema.decodeUnknownEffect(DeviceCode);
const decodePollAnswer = Schema.decodeUnknownEffect(PollAnswer);

const User = Schema.Struct({ login: Schema.String });
const Repository = Schema.Struct({ private: Schema.Boolean, clone_url: Schema.String });
const ListedRepository = Schema.Struct({
  full_name: Schema.String,
  private: Schema.Boolean,
  clone_url: Schema.String,
  owner: Schema.Struct({ login: Schema.String }),
  pushed_at: Schema.NullOr(Schema.String),
});

class ConnectFailed extends Data.TaggedError("ConnectFailed")<{
  readonly problem: GitHubProblem;
  readonly detail: string;
}> {}

const failed = (detail: unknown) =>
  new ConnectFailed({ problem: "failed", detail: String(detail) });
const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });
const refused = (reason: RemoteRefused["reason"]) => new RemoteRefused({ reason });

const USER_AGENT = "Glose";
const MIN_INTERVAL = 5;
const SLOW_DOWN = 5;
const REQUEST_TIMEOUT = "30 seconds";
const PAGE = 100;

const decodeUser = Schema.decodeUnknownEffect(User);
const decodeRepository = Schema.decodeUnknownEffect(Repository);
const decodeListed = Schema.decodeUnknownEffect(Schema.Array(ListedRepository));

type DeviceCode = typeof DeviceCode.Type;
type PollAnswer = typeof PollAnswer.Type;
type ListedRepository = typeof ListedRepository.Type;

interface SavedStore {
  readonly fs: FileSystem.FileSystem;
  readonly dataDir: string;
  readonly file: string;
  readonly lock: Semaphore.Semaphore;
}

interface GitHubContext extends SavedStore {
  readonly api: (typeof GitHubApi)["Service"];
  readonly browser: (typeof Browser)["Service"];
  readonly http: HttpClient.HttpClient;
  readonly status: SubscriptionRef.SubscriptionRef<GitHubStatus>;
  readonly attempt: FiberHandle.FiberHandle<void, never>;
}

const readSaved = (store: SavedStore) =>
  store.lock
    .withPermit(
      Effect.gen(function* () {
        if (!(yield* store.fs.exists(store.file))) return null;
        return yield* store.fs.readFileString(store.file).pipe(Effect.flatMap(decodeSaved));
      }),
    )
    .pipe(Effect.mapError(storageError));

const writeSaved = (store: SavedStore, saved: Saved | null) =>
  store.lock
    .withPermit(
      saved === null
        ? store.fs.remove(store.file, { force: true })
        : Effect.gen(function* () {
            yield* store.fs.makeDirectory(store.dataDir, { recursive: true });
            yield* writePrivateFileAtomic(store.fs, store.file, yield* encodeSaved(saved));
          }),
    )
    .pipe(Effect.mapError(storageError));

const statusOf = (
  api: GitHubContext["api"],
  saved: Saved | null,
  problem: GitHubProblem | null,
): GitHubStatus => {
  if (api.clientId === "") return { _tag: "Unavailable" };
  return saved === null
    ? { _tag: "Disconnected", problem }
    : { _tag: "Connected", login: saved.login };
};

const publish = (ctx: GitHubContext, problem: GitHubProblem | null) =>
  readSaved(ctx).pipe(
    Effect.flatMap((saved) => SubscriptionRef.set(ctx.status, statusOf(ctx.api, saved, problem))),
    Effect.catch(() => SubscriptionRef.set(ctx.status, statusOf(ctx.api, null, "failed"))),
  );

const postForm = (ctx: GitHubContext, url: string, form: Record<string, string>) =>
  ctx.http
    .execute(
      HttpClientRequest.post(url).pipe(
        HttpClientRequest.acceptJson,
        HttpClientRequest.setHeader("User-Agent", USER_AGENT),
        HttpClientRequest.bodyUrlParams(form),
      ),
    )
    .pipe(
      Effect.flatMap((response) => response.json),
      Effect.timeout(REQUEST_TIMEOUT),
      Effect.mapError(failed),
    );

const apiRequest = (
  ctx: GitHubContext,
  token: string,
  request: HttpClientRequest.HttpClientRequest,
) =>
  ctx.http
    .execute(
      request.pipe(
        HttpClientRequest.bearerToken(token),
        HttpClientRequest.setHeaders({
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": USER_AGENT,
        }),
      ),
    )
    .pipe(Effect.timeout(REQUEST_TIMEOUT));

const pollToken = Effect.fn("GitHub.pollToken")(function* (ctx: GitHubContext, code: DeviceCode) {
  const deadline = (yield* Clock.currentTimeMillis) + code.expires_in * 1000;
  let interval = Math.max(code.interval, MIN_INTERVAL);
  let token: string | undefined;
  while (token === undefined) {
    yield* Effect.sleep(Duration.seconds(interval));
    if ((yield* Clock.currentTimeMillis) >= deadline) {
      return yield* new ConnectFailed({ problem: "timed-out", detail: "code expired" });
    }
    const answer = yield* postForm(ctx, ctx.api.tokenUrl, {
      client_id: ctx.api.clientId,
      device_code: code.device_code,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    }).pipe(
      Effect.flatMap(decodePollAnswer),
      Effect.orElseSucceed((): PollAnswer => ({ error: "authorization_pending" })),
    );
    if (answer.access_token !== undefined) token = answer.access_token;
    else if (answer.error === "authorization_pending") continue;
    else if (answer.error === "slow_down") interval = answer.interval ?? interval + SLOW_DOWN;
    else if (answer.error === "expired_token") {
      return yield* new ConnectFailed({ problem: "timed-out", detail: "code expired" });
    } else if (answer.error === "access_denied") {
      return yield* new ConnectFailed({ problem: "declined", detail: "access denied" });
    } else return yield* failed(`device flow error ${answer.error ?? "without a token"}`);
  }
  return token;
});

const signIn = Effect.fn("GitHub.signIn")(function* (ctx: GitHubContext) {
  const { api } = ctx;
  const code = yield* postForm(ctx, api.deviceCodeUrl, {
    client_id: api.clientId,
    scope: SCOPE,
  }).pipe(Effect.flatMap(decodeDeviceCode), Effect.mapError(failed));
  yield* SubscriptionRef.set(ctx.status, {
    _tag: "Connecting",
    userCode: code.user_code,
    verificationUri: code.verification_uri,
  });
  yield* ctx.browser.open(code.verification_uri);

  const token = yield* pollToken(ctx, code);
  const user = yield* apiRequest(ctx, token, HttpClientRequest.get(`${api.apiUrl}/user`)).pipe(
    Effect.filterOrFail(
      (response) => response.status === 200,
      (response) => `GitHub answered ${response.status}`,
    ),
    Effect.flatMap((response) => response.json),
    Effect.flatMap(decodeUser),
    Effect.mapError(failed),
  );
  yield* writeSaved(ctx, { login: user.login, token }).pipe(Effect.mapError(failed));
});

const runAttempt = (ctx: GitHubContext) =>
  signIn(ctx).pipe(
    Effect.andThen(publish(ctx, null)),
    Effect.catchTags({
      ConnectFailed: (error) =>
        Effect.logWarning("GitHub sign-in failed", error.detail).pipe(
          Effect.andThen(publish(ctx, error.problem)),
        ),
    }),
    Effect.onInterrupt(() => publish(ctx, null)),
  );

const expired = (ctx: GitHubContext) =>
  writeSaved(ctx, null).pipe(Effect.ignore, Effect.andThen(publish(ctx, "expired")));

const signedIn = (ctx: GitHubContext) =>
  readSaved(ctx).pipe(
    Effect.orElseSucceed(() => null),
    Effect.flatMap((saved) =>
      saved === null ? Effect.fail(refused("github-not-connected")) : Effect.succeed(saved),
    ),
  );

const call = (ctx: GitHubContext, saved: Saved, request: HttpClientRequest.HttpClientRequest) =>
  apiRequest(ctx, saved.token, request).pipe(
    Effect.tapError((error) => Effect.logWarning("GitHub did not answer", error)),
    Effect.mapError(() => refused("github-failed")),
  );

const unexpected = (ctx: GitHubContext, response: HttpClientResponse.HttpClientResponse) =>
  response.status === 401
    ? expired(ctx).pipe(Effect.andThen(Effect.fail(refused("github-not-connected"))))
    : Effect.logWarning(`GitHub answered ${response.status}`).pipe(
        Effect.andThen(Effect.fail(refused("github-failed"))),
      );

const usable = (response: HttpClientResponse.HttpClientResponse) =>
  response.json.pipe(
    Effect.flatMap(decodeRepository),
    Effect.mapError(() => refused("github-failed")),
    Effect.flatMap((repo) =>
      repo.private ? Effect.succeed(repo.clone_url) : Effect.fail(refused("public-repository")),
    ),
  );

const repository = Effect.fn("GitHub.repository")(function* (ctx: GitHubContext, name: string) {
  const { api } = ctx;
  const saved = yield* signedIn(ctx);
  const found = yield* call(
    ctx,
    saved,
    HttpClientRequest.get(
      `${api.apiUrl}/repos/${encodeURIComponent(saved.login)}/${encodeURIComponent(name)}`,
    ),
  );
  if (found.status === 200) return yield* usable(found);
  if (found.status !== 404) return yield* unexpected(ctx, found);

  const made = yield* call(
    ctx,
    saved,
    HttpClientRequest.post(`${api.apiUrl}/user/repos`).pipe(
      HttpClientRequest.bodyJsonUnsafe({
        name,
        private: true,
        description: "Versions of a Glose Vault",
        has_issues: false,
        has_projects: false,
        has_wiki: false,
      }),
    ),
  );
  return made.status === 201 ? yield* usable(made) : yield* unexpected(ctx, made);
});

const holdsVault = (ctx: GitHubContext, saved: Saved, repo: ListedRepository) =>
  call(
    ctx,
    saved,
    HttpClientRequest.get(
      `${ctx.api.apiUrl}/repos/${repo.full_name
        .split("/")
        .map(encodeURIComponent)
        .join("/")}/contents/.glose/settings.json`,
    ),
  ).pipe(
    Effect.map((response) => response.status === 200),
    Effect.orElseSucceed(() => false),
  );

const pushedAtOf = (pushedAt: string | null) => {
  if (pushedAt === null) return null;
  const time = Date.parse(pushedAt);
  return Number.isNaN(time) || time === 0 ? null : time;
};

const repositories = Effect.fn("GitHub.repositories")(function* (ctx: GitHubContext) {
  const saved = yield* signedIn(ctx);
  const all: Array<ListedRepository> = [];
  for (let page = 1; ; page++) {
    const listed = yield* call(
      ctx,
      saved,
      HttpClientRequest.get(`${ctx.api.apiUrl}/user/repos`).pipe(
        HttpClientRequest.setUrlParams({
          affiliation: "owner,collaborator,organization_member",
          sort: "pushed",
          per_page: String(PAGE),
          page: String(page),
        }),
      ),
    );
    if (listed.status !== 200) return yield* unexpected(ctx, listed);
    const repos = yield* listed.json.pipe(
      Effect.flatMap(decodeListed),
      Effect.mapError(() => refused("github-failed")),
    );
    all.push(...repos);
    if (repos.length < PAGE) break;
  }
  const own = all.filter((repo) => repo.private);
  const vaults = yield* Effect.forEach(own, (repo) => holdsVault(ctx, saved, repo), {
    concurrency: 8,
  });
  const found = own.map((repo, index): GitHubRepository => ({
    fullName: repo.full_name,
    owner: repo.owner.login,
    url: repo.clone_url,
    shared: repo.owner.login.toLowerCase() !== saved.login.toLowerCase(),
    vault: vaults[index] ?? false,
    pushedAt: pushedAtOf(repo.pushed_at),
  }));
  return found.toSorted((a, b) => Number(b.vault) - Number(a.vault));
});

const rest = Effect.fn("GitHub.rest")(function* (ctx: GitHubContext, request: RestRequest) {
  const saved = yield* signedIn(ctx);
  const url = `${ctx.api.apiUrl}${request.path}`;
  const base = request.method === "GET" ? HttpClientRequest.get(url) : HttpClientRequest.put(url);
  const withQuery =
    request.query === undefined ? base : HttpClientRequest.setUrlParams(base, request.query);
  const full =
    request.body === undefined
      ? withQuery
      : HttpClientRequest.bodyJsonUnsafe(withQuery, request.body);
  const response = yield* apiRequest(ctx, saved.token, full).pipe(
    Effect.tapError((error) => Effect.logWarning("GitHub did not answer", error)),
    Effect.mapError(() => refused("unreachable")),
  );
  if (response.status === 401) return yield* unexpected(ctx, response);
  const body = yield* response.json.pipe(Effect.orElseSucceed((): unknown => null));
  return { status: response.status, body };
});

const disconnect = Effect.fn("GitHub.disconnect")(function* (ctx: GitHubContext) {
  yield* FiberHandle.clear(ctx.attempt);
  yield* writeSaved(ctx, null);
  yield* publish(ctx, null);
});

const gitConfigOf = (ctx: GitHubContext, saved: Saved | null): Readonly<Record<string, string>> =>
  saved === null
    ? {}
    : {
        [`http.${ctx.api.gitUrl}.extraHeader`]: `Authorization: Basic ${Buffer.from(
          `${saved.login}:${saved.token}`,
        ).toString("base64")}`,
      };

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { dataDir } = yield* ServerConfig.ServerConfig;
  const api = yield* GitHubApi;
  const browser = yield* Browser;
  const http = yield* HttpClient.HttpClient;
  const file = path.join(dataDir, "github.json");
  const store: SavedStore = { fs, dataDir, file, lock: yield* Semaphore.make(1) };

  const status = yield* SubscriptionRef.make<GitHubStatus>(
    statusOf(api, yield* readSaved(store).pipe(Effect.orElseSucceed(() => null)), null),
  );
  const ctx: GitHubContext = {
    ...store,
    api,
    browser,
    http,
    status,
    attempt: yield* FiberHandle.make<void, never>(),
  };

  return GitHub.of({
    status: SubscriptionRef.changes(status),
    connect:
      api.clientId === ""
        ? Effect.void
        : FiberHandle.clear(ctx.attempt).pipe(
            Effect.andThen(FiberHandle.run(ctx.attempt, runAttempt(ctx))),
            Effect.asVoid,
          ),
    cancel: FiberHandle.clear(ctx.attempt),
    disconnect: disconnect(ctx),
    repository: (name) => repository(ctx, name),
    repositories: repositories(ctx),
    rest: (request) => rest(ctx, request),
    gitConfig: readSaved(ctx).pipe(
      Effect.map((saved) => gitConfigOf(ctx, saved)),
      Effect.orElseSucceed(() => ({})),
    ),
  });
});

export const layer = Layer.effect(GitHub, make);
