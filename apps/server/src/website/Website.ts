import {
  type CreateWebsite,
  type OwnAddress,
  PublicationExists,
  type PublicationRecord,
  type SiteManifest,
  type SettingsView,
  type StorageError,
  sitePostFile,
  sitePostPath,
  sitePostUrl,
  type WebsiteCreation,
  type WebsiteOnGitHub,
  type WebsiteStatus,
  type WebsiteUnavailable,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import type * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { GitHub, type RestAnswer } from "../github/GitHub.ts";
import * as Settings from "../settings/Settings.ts";
import { address, setAddress } from "./address.ts";
import { startCreating } from "./create.ts";
import {
  decodeCommitted,
  decodeExisting,
  decodeListed,
  filePath,
  domainPending,
  liveAddress,
  manifestOf,
  PAGE,
  pagesOf,
  repoPath,
  rest,
  siteOf,
  unavailable,
  untilOnline,
  type WebsiteContext,
} from "./remote.ts";

export { PAGES_A_RECORDS } from "./address.ts";
export { COPY_GIVE_UP, COPY_POLL, TEMPLATE } from "./create.ts";
export { GIVE_UP, NO_RUN_GRACE, POLL } from "./remote.ts";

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
    readonly creation: Stream.Stream<WebsiteCreation>;
    readonly create: (input: CreateWebsite) => Effect.Effect<void>;
    readonly address: (repository: string) => Effect.Effect<OwnAddress, WebsiteUnavailable>;
    readonly setAddress: (
      repository: string,
      domain: string | null,
    ) => Effect.Effect<OwnAddress, WebsiteUnavailable>;
  }
>()("glose/website/Website") {}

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

interface Watched {
  readonly dispatch: Dispatch;
  readonly repository: string;
  readonly sha: string;
  readonly post: SitePost;
  readonly record: PublicationRecord;
  readonly probe: boolean;
}

const watch = Effect.fn("Website.watch")(function* (ctx: WebsiteContext, watched: Watched) {
  const { dispatch } = watched;
  const outcome = yield* untilOnline(ctx, {
    repository: watched.repository,
    sha: watched.sha,
    url: dispatch.url,
    probe: watched.probe,
  });
  if (outcome.kind !== "online") {
    yield* SubscriptionRef.set(ctx.status, {
      ...dispatch,
      _tag: "NotOnline",
      reason: outcome.kind,
      detail: outcome.detail,
    });
    return;
  }
  yield* watched.post.onOnline(watched.record);
  const onlineAt = yield* Clock.currentTimeMillis;
  const online = { ...dispatch, _tag: "Online", onlineAt, record: watched.record } as const;
  yield* SubscriptionRef.set(ctx.status, online);
});

const send = Effect.fn("Website.send")(function* (ctx: WebsiteContext, post: SitePost) {
  const site = (yield* ctx.settings.get).settings.siteGitHub ?? null;
  if (site === null) return yield* unavailable("not-chosen");
  const { repository } = site;
  const written = yield* manifestOf(ctx, repository);
  const pages = yield* pagesOf(ctx, repository).pipe(Effect.orElseSucceed(() => null));
  const live = liveAddress(pages);
  const manifest = live === null ? written : { ...written, url: live };
  if (manifest.url !== site.url) {
    yield* ctx.settings.setSiteGitHub({ ...site, url: manifest.url }).pipe(Effect.ignore);
  }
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
    watch(ctx, { dispatch, repository, sha, post, record, probe: !domainPending(pages) }),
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
    creation: yield* SubscriptionRef.make<WebsiteCreation>({ _tag: "Idle" }),
    creating: yield* FiberHandle.make<void, never>(),
  };
  return Website.of({
    status: SubscriptionRef.changes(ctx.status),
    sites: sites(ctx),
    choose: (repository) => choose(ctx, repository),
    send: (post) => send(ctx, post),
    creation: SubscriptionRef.changes(ctx.creation),
    create: (input) => startCreating(ctx, input),
    address: (repository) => address(ctx, repository),
    setAddress: (repository, domain) => setAddress(ctx, repository, domain),
  });
});

export const layer = Layer.effect(Website, make);
