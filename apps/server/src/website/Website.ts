import {
  PublicationExists,
  type PublicationRecord,
  type RemoteRefused,
  SITE_MANIFEST,
  SiteManifest,
  type SettingsView,
  type StorageError,
  sitePostFile,
  sitePostPath,
  sitePostUrl,
  type WebsiteOnGitHub,
  type WebsiteStatus,
  WebsiteUnavailable,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { GitHub, type RestAnswer, type RestRequest } from "../github/GitHub.ts";
import * as Settings from "../settings/Settings.ts";

export interface SitePost {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly markdown: string;
  readonly replace: boolean;
  readonly previous: string | null;
  readonly onOnline: (record: PublicationRecord) => Effect.Effect<void>;
}

export class Website extends Context.Service<
  Website,
  {
    readonly status: Stream.Stream<WebsiteStatus>;
    readonly sites: Effect.Effect<ReadonlyArray<WebsiteOnGitHub>, WebsiteUnavailable>;
    readonly choose: (
      repository: string,
    ) => Effect.Effect<SettingsView, WebsiteUnavailable | StorageError>;
    readonly send: (
      post: SitePost,
    ) => Effect.Effect<void, WebsiteUnavailable | PublicationExists | StorageError>;
  }
>()("glose/website/Website") {}

export const POLL = Duration.seconds(10);
export const NO_RUN_GRACE = Duration.seconds(90);
export const GIVE_UP = Duration.minutes(20);

const PAGE = 100;
const OK_CONCLUSIONS: ReadonlySet<string> = new Set(["success", "skipped", "neutral"]);

const Contents = Schema.Struct({ content: Schema.String, sha: Schema.String });
const Existing = Schema.Struct({ sha: Schema.String });
const Listed = Schema.Array(
  Schema.Struct({
    full_name: Schema.String,
    permissions: Schema.optionalKey(Schema.Struct({ push: Schema.Boolean })),
  }),
);
const Committed = Schema.Struct({
  commit: Schema.Struct({ sha: Schema.String }),
  content: Schema.Struct({ sha: Schema.String }),
});
const Runs = Schema.Struct({
  workflow_runs: Schema.Array(
    Schema.Struct({
      name: Schema.optionalKey(Schema.NullOr(Schema.String)),
      status: Schema.NullOr(Schema.String),
      conclusion: Schema.NullOr(Schema.String),
      html_url: Schema.String,
    }),
  ),
});
const decodeContents = Schema.decodeUnknownEffect(Contents);
const decodeExisting = Schema.decodeUnknownEffect(Existing);
const decodeListed = Schema.decodeUnknownEffect(Listed);
const decodeCommitted = Schema.decodeUnknownEffect(Committed);
const decodeRuns = Schema.decodeUnknownEffect(Runs);
const decodeManifestJson = Schema.decodeUnknownEffect(Schema.fromJsonString(SiteManifest));

const unavailable = (reason: WebsiteUnavailable["reason"]) => new WebsiteUnavailable({ reason });

const reasonOf = (error: RemoteRefused): WebsiteUnavailable["reason"] => {
  if (error.reason === "github-not-connected") return "not-connected";
  return error.reason === "unreachable" ? "offline" : "failed";
};

const repoPath = (repository: string) => repository.split("/").map(encodeURIComponent).join("/");

const filePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

interface WebsiteContext {
  readonly github: GitHub["Service"];
  readonly settings: Settings.Settings["Service"];
  readonly http: HttpClient.HttpClient;
  readonly status: SubscriptionRef.SubscriptionRef<WebsiteStatus>;
  readonly watch: FiberHandle.FiberHandle<void, never>;
  readonly sent: Map<string, string>;
}

const rest = (ctx: WebsiteContext, request: RestRequest) =>
  ctx.github.rest(request).pipe(Effect.mapError((error) => unavailable(reasonOf(error))));

const manifestOf = Effect.fn("Website.manifest")(function* (
  ctx: WebsiteContext,
  repository: string,
) {
  const answer = yield* rest(ctx, {
    method: "GET",
    path: `/repos/${repoPath(repository)}/contents/${SITE_MANIFEST}`,
  });
  if (answer.status === 404) return yield* unavailable("not-set-up");
  if (answer.status === 403) return yield* unavailable("no-access");
  if (answer.status !== 200) return yield* unavailable("failed");
  const file = yield* decodeContents(answer.body).pipe(
    Effect.mapError(() => unavailable("not-set-up")),
  );
  return yield* decodeManifestJson(Buffer.from(file.content, "base64").toString("utf8")).pipe(
    Effect.mapError(() => unavailable("not-set-up")),
  );
});

const siteOf = (repository: string, manifest: SiteManifest): WebsiteOnGitHub => ({
  repository,
  name: manifest.name,
  url: manifest.url,
});

const repositories = Effect.fn("Website.repositories")(function* (ctx: WebsiteContext) {
  const all: Array<string> = [];
  for (let page = 1; ; page++) {
    const answer = yield* rest(ctx, {
      method: "GET",
      path: "/user/repos",
      query: {
        affiliation: "owner,collaborator,organization_member",
        sort: "pushed",
        per_page: String(PAGE),
        page: String(page),
      },
    });
    if (answer.status !== 200) return yield* unavailable("failed");
    const repos = yield* decodeListed(answer.body).pipe(
      Effect.mapError(() => unavailable("failed")),
    );
    all.push(
      ...repos.filter((repo) => repo.permissions?.push !== false).map((repo) => repo.full_name),
    );
    if (repos.length < PAGE) return all;
  }
});

const sites = Effect.fn("Website.sites")(function* (ctx: WebsiteContext) {
  const found = yield* Effect.forEach(
    yield* repositories(ctx),
    (repository) =>
      manifestOf(ctx, repository).pipe(
        Effect.map((manifest): ReadonlyArray<WebsiteOnGitHub> => [siteOf(repository, manifest)]),
        Effect.orElseSucceed((): ReadonlyArray<WebsiteOnGitHub> => []),
      ),
    { concurrency: 8 },
  );
  return found.flat();
});

const choose = Effect.fn("Website.choose")(function* (ctx: WebsiteContext, repository: string) {
  const manifest = yield* manifestOf(ctx, repository);
  return yield* ctx.settings.setSiteGitHub(siteOf(repository, manifest));
});

interface Target {
  readonly repository: string;
  readonly manifest: SiteManifest;
  readonly path: string;
  readonly file: string;
}

interface Sending {
  readonly target: Target;
  readonly post: SitePost;
}

const contentsPath = ({ repository, path }: Target) =>
  `/repos/${repoPath(repository)}/contents/${filePath(path)}`;

const existingSha = Effect.fn("Website.existingSha")(function* (
  ctx: WebsiteContext,
  target: Target,
) {
  const { branch } = target.manifest;
  const answer = yield* rest(ctx, {
    method: "GET",
    path: contentsPath(target),
    ...(branch === undefined ? {} : { query: { ref: branch } }),
  });
  if (answer.status === 404) return null;
  if (answer.status === 403) return yield* unavailable("no-access");
  if (answer.status !== 200) return yield* unavailable("failed");
  const existing = yield* decodeExisting(answer.body).pipe(
    Effect.mapError(() => unavailable("failed")),
  );
  return existing.sha;
});

const put = (ctx: WebsiteContext, { target, post }: Sending, sha: string | null) => {
  const { branch } = target.manifest;
  return rest(ctx, {
    method: "PUT",
    path: contentsPath(target),
    body: {
      message: `Publish "${post.title}"`,
      content: Buffer.from(post.markdown, "utf8").toString("base64"),
      ...(branch === undefined ? {} : { branch }),
      ...(sha === null ? {} : { sha }),
    },
  });
};

const isConflict = (answer: RestAnswer) => answer.status === 409 || answer.status === 422;

const ATTEMPTS = 2;

const commit = Effect.fn("Website.commit")(function* (ctx: WebsiteContext, sending: Sending) {
  const { target, post } = sending;
  const { file } = target;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const sha = yield* existingSha(ctx, target);
    const ours = post.previous === file || (sha !== null && ctx.sent.get(file) === sha);
    if (sha !== null && !post.replace && !ours) {
      return yield* new PublicationExists({ file: target.path });
    }
    const answer = yield* put(ctx, sending, sha);
    if (answer.status === 200 || answer.status === 201) {
      const committed = yield* decodeCommitted(answer.body).pipe(
        Effect.mapError(() => unavailable("failed")),
      );
      ctx.sent.set(file, committed.content.sha);
      return committed.commit.sha;
    }
    if (answer.status === 403 || answer.status === 404) return yield* unavailable("no-access");
    if (!isConflict(answer)) return yield* unavailable("failed");
  }
  return yield* unavailable("failed");
});

type Dispatch = Extract<WebsiteStatus, { readonly _tag: "Building" }>;

type RunsState =
  | { readonly kind: "waiting"; readonly runs: number | null }
  | { readonly kind: "built" }
  | { readonly kind: "failed"; readonly detail: string };

const runsState = Effect.fn("Website.runs")(function* (
  ctx: WebsiteContext,
  repository: string,
  sha: string,
) {
  const answer = yield* rest(ctx, {
    method: "GET",
    path: `/repos/${repoPath(repository)}/actions/runs`,
    query: { head_sha: sha },
  }).pipe(Effect.orElseSucceed((): RestAnswer => ({ status: 0, body: null })));
  const runs =
    answer.status === 200
      ? yield* decodeRuns(answer.body).pipe(
          Effect.map((decoded) => decoded.workflow_runs),
          Effect.orElseSucceed(() => null),
        )
      : null;
  if (runs === null) return { kind: "waiting", runs: null } satisfies RunsState;
  const failed = runs.find(
    (run) => run.status === "completed" && !OK_CONCLUSIONS.has(run.conclusion ?? ""),
  );
  if (failed !== undefined) {
    const name = failed.name ?? "build";
    const conclusion = failed.conclusion ?? "unknown";
    return {
      kind: "failed",
      detail: `GitHub Actions run "${name}" ended as ${conclusion}: ${failed.html_url}`,
    } satisfies RunsState;
  }
  if (runs.length > 0 && runs.every((run) => run.status === "completed")) {
    return { kind: "built" } satisfies RunsState;
  }
  return { kind: "waiting", runs: runs.length } satisfies RunsState;
});

const answers = (ctx: WebsiteContext, url: string) =>
  ctx.http.execute(HttpClientRequest.get(url)).pipe(
    Effect.timeout("30 seconds"),
    Effect.map((response) => response.status === 200),
    Effect.orElseSucceed(() => false),
  );

interface Watched {
  readonly dispatch: Dispatch;
  readonly repository: string;
  readonly sha: string;
  readonly post: SitePost;
  readonly record: PublicationRecord;
}

const timedOutDetail = ({ dispatch, sha }: Watched, built: boolean) =>
  built
    ? `The website was built, but ${dispatch.url} did not answer within ${Duration.format(GIVE_UP)}.`
    : `GitHub Actions did not finish building commit ${sha} within ${Duration.format(GIVE_UP)}.`;

const watch = Effect.fn("Website.watch")(function* (ctx: WebsiteContext, watched: Watched) {
  const { dispatch } = watched;
  const start = yield* Clock.currentTimeMillis;
  const since = Effect.map(Clock.currentTimeMillis, (now) => Duration.millis(now - start));
  let built = false;
  while (Duration.isLessThan(yield* since, GIVE_UP)) {
    yield* Effect.sleep(POLL);
    if (!built) {
      const state = yield* runsState(ctx, watched.repository, watched.sha);
      if (state.kind === "failed") {
        const reason = "build-failed";
        yield* SubscriptionRef.set(ctx.status, {
          ...dispatch,
          _tag: "NotOnline",
          reason,
          detail: state.detail,
        });
        return;
      }
      const noRuns = state.kind === "waiting" && state.runs === 0;
      built =
        state.kind === "built" ||
        (noRuns && Duration.isGreaterThanOrEqualTo(yield* since, NO_RUN_GRACE));
      if (!built) continue;
    }
    if (yield* answers(ctx, dispatch.url)) {
      yield* watched.post.onOnline(watched.record);
      const onlineAt = yield* Clock.currentTimeMillis;
      const online = { ...dispatch, _tag: "Online", onlineAt, record: watched.record } as const;
      yield* SubscriptionRef.set(ctx.status, online);
      return;
    }
  }
  yield* SubscriptionRef.set(ctx.status, {
    ...dispatch,
    _tag: "NotOnline",
    reason: "timed-out",
    detail: timedOutDetail(watched, built),
  });
});

const send = Effect.fn("Website.send")(function* (ctx: WebsiteContext, post: SitePost) {
  const site = (yield* ctx.settings.get).settings.siteGitHub ?? null;
  if (site === null) return yield* unavailable("not-chosen");
  const { repository } = site;
  const manifest = yield* manifestOf(ctx, repository);
  const path = sitePostPath(manifest, post.date, post.title);
  const file = sitePostFile(repository, path);
  const sha = yield* commit(ctx, { target: { repository, manifest, path, file }, post });
  const dispatch: Dispatch = {
    _tag: "Building",
    id: post.id,
    title: post.title,
    site: manifest.name,
    url: sitePostUrl(manifest, post.date, post.title),
    sentAt: yield* Clock.currentTimeMillis,
  };
  yield* SubscriptionRef.set(ctx.status, dispatch);
  const record: PublicationRecord = { date: post.date, file, url: dispatch.url };
  return yield* FiberHandle.run(
    ctx.watch,
    watch(ctx, { dispatch, repository, sha, post, record }),
  ).pipe(Effect.asVoid);
});

export const make = Effect.gen(function* () {
  const ctx: WebsiteContext = {
    github: yield* GitHub,
    settings: yield* Settings.Settings,
    http: yield* HttpClient.HttpClient,
    status: yield* SubscriptionRef.make<WebsiteStatus>({ _tag: "Idle" }),
    watch: yield* FiberHandle.make<void, never>(),
    sent: new Map(),
  };
  return Website.of({
    status: SubscriptionRef.changes(ctx.status),
    sites: sites(ctx),
    choose: (repository) => choose(ctx, repository),
    send: (post) => send(ctx, post),
  });
});

export const layer = Layer.effect(Website, make);
