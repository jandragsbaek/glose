import {
  type RemoteRefused,
  SITE_MANIFEST,
  SiteManifest,
  type WebsiteCreation,
  type WebsiteOnGitHub,
  type WebsiteStatus,
  WebsiteUnavailable,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as FiberHandle from "effect/FiberHandle";
import type * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Schema from "effect/Schema";
import type * as SubscriptionRef from "effect/SubscriptionRef";

import type { GitHub, RestAnswer, RestRequest } from "../github/GitHub.ts";
import type * as Settings from "../settings/Settings.ts";

export const POLL = Duration.seconds(10);
export const NO_RUN_GRACE = Duration.seconds(90);
export const GIVE_UP = Duration.minutes(20);

export const PAGE = 100;
export const OK_CONCLUSIONS: ReadonlySet<string> = new Set(["success", "skipped", "neutral"]);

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
export const decodeContents = Schema.decodeUnknownEffect(Contents);
export const decodeExisting = Schema.decodeUnknownEffect(Existing);
export const decodeListed = Schema.decodeUnknownEffect(Listed);
export const decodeCommitted = Schema.decodeUnknownEffect(Committed);
export const decodeRuns = Schema.decodeUnknownEffect(Runs);
export const Pages = Schema.Struct({
  html_url: Schema.optionalKey(Schema.NullOr(Schema.String)),
  cname: Schema.optionalKey(Schema.NullOr(Schema.String)),
  https_enforced: Schema.optionalKey(Schema.Boolean),
  https_certificate: Schema.optionalKey(Schema.NullOr(Schema.Struct({ state: Schema.String }))),
});
export type Pages = typeof Pages.Type;
export const decodePages = Schema.decodeUnknownEffect(Pages);
export const decodeUser = Schema.decodeUnknownEffect(Schema.Struct({ login: Schema.String }));
export const decodeManifestJson = Schema.decodeUnknownEffect(Schema.fromJsonString(SiteManifest));

export const unavailable = (reason: WebsiteUnavailable["reason"]) =>
  new WebsiteUnavailable({ reason });

export const reasonOf = (error: RemoteRefused): WebsiteUnavailable["reason"] => {
  if (error.reason === "github-not-connected") return "not-connected";
  return error.reason === "unreachable" ? "offline" : "failed";
};

export const repoPath = (repository: string) =>
  repository.split("/").map(encodeURIComponent).join("/");

export const filePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export interface WebsiteContext {
  readonly github: GitHub["Service"];
  readonly settings: Settings.Settings["Service"];
  readonly http: HttpClient.HttpClient;
  readonly status: SubscriptionRef.SubscriptionRef<WebsiteStatus>;
  readonly watch: FiberHandle.FiberHandle<void, never>;
  readonly sent: Map<string, string>;
  readonly creation: SubscriptionRef.SubscriptionRef<WebsiteCreation>;
  readonly creating: FiberHandle.FiberHandle<void, never>;
}

export const rest = (ctx: WebsiteContext, request: RestRequest) =>
  ctx.github.rest(request).pipe(Effect.mapError((error) => unavailable(reasonOf(error))));

export const manifestOf = Effect.fn("Website.manifest")(function* (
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

export const siteOf = (repository: string, manifest: SiteManifest): WebsiteOnGitHub => ({
  repository,
  name: manifest.name,
  url: manifest.url,
});

type RunsState =
  | { readonly kind: "waiting"; readonly runs: number | null }
  | { readonly kind: "built" }
  | { readonly kind: "failed"; readonly detail: string };

export const runsState = Effect.fn("Website.runs")(function* (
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

export const answers = (ctx: WebsiteContext, url: string) =>
  ctx.http.execute(HttpClientRequest.get(url)).pipe(
    Effect.timeout("30 seconds"),
    Effect.map((response) => response.status === 200),
    Effect.orElseSucceed(() => false),
  );

export type Outcome =
  | { readonly kind: "online" }
  | { readonly kind: "build-failed" | "timed-out"; readonly detail: string };

const timedOutDetail = (url: string, sha: string, built: boolean) =>
  built
    ? `The website was built, but ${url} did not answer within ${Duration.format(GIVE_UP)}.`
    : `GitHub Actions did not finish building commit ${sha} within ${Duration.format(GIVE_UP)}.`;

export interface Commit {
  readonly repository: string;
  readonly sha: string;
  readonly url: string;
  readonly probe: boolean;
}

export const untilOnline = Effect.fn("Website.untilOnline")(function* (
  ctx: WebsiteContext,
  { repository, sha, url, probe }: Commit,
) {
  const start = yield* Clock.currentTimeMillis;
  const since = Effect.map(Clock.currentTimeMillis, (now) => Duration.millis(now - start));
  let built = false;
  while (Duration.isLessThan(yield* since, GIVE_UP)) {
    yield* Effect.sleep(POLL);
    if (!built) {
      const state = yield* runsState(ctx, repository, sha);
      if (state.kind === "failed") {
        return { kind: "build-failed", detail: state.detail } satisfies Outcome;
      }
      const noRuns = state.kind === "waiting" && state.runs === 0;
      built =
        state.kind === "built" ||
        (probe && noRuns && Duration.isGreaterThanOrEqualTo(yield* since, NO_RUN_GRACE));
      if (!built) continue;
    }
    if (!probe || (yield* answers(ctx, url))) return { kind: "online" } satisfies Outcome;
  }
  return { kind: "timed-out", detail: timedOutDetail(url, sha, built) } satisfies Outcome;
});

export const pagesOf = Effect.fn("Website.pages")(function* (
  ctx: WebsiteContext,
  repository: string,
) {
  const answer = yield* rest(ctx, { method: "GET", path: `/repos/${repoPath(repository)}/pages` });
  if (answer.status === 404) return null;
  if (answer.status === 403) return yield* unavailable("no-access");
  if (answer.status !== 200) return yield* unavailable("failed");
  return yield* decodePages(answer.body).pipe(Effect.mapError(() => unavailable("failed")));
});

export const isSecure = (pages: Pages) => pages.https_certificate?.state === "approved";

export const domainPending = (pages: Pages | null) =>
  pages !== null && (pages.cname ?? null) !== null && !isSecure(pages);

export const liveAddress = (pages: Pages | null): string | null => {
  const html = pages?.html_url ?? null;
  if (pages === null || html === null) return null;
  const domain = pages.cname ?? null;
  if (domain !== null && !isSecure(pages)) return null;
  return html.replace(/^http:/u, "https:");
};
