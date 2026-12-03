import type { PublicationRecord, WebsiteCreation, WebsiteStatus } from "@glose/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import { Browser } from "../chatgpt/Browser.ts";
import * as ServerConfig from "../config.ts";
import * as GitHub from "../github/GitHub.ts";
import { GitHubApi } from "../github/GitHubApi.ts";
import * as Settings from "../settings/Settings.ts";
import { layer, type SitePost, Website } from "../website/Website.ts";
import { makeDirs } from "./services.ts";

export const API = "https://api.github.test";
export const REPO = "bogreolen/bogreolen.github.io";
export const CONTENTS = `${API}/repos/${REPO}/contents`;
export const POST_PATH = "src/_posts/2026-12-03-why-i-stopped-multitasking.md";
export const POST_URL = "https://bogreolen.github.io/2026/12/03/why-i-stopped-multitasking/";
export const FILE = `github.com/${REPO}/${POST_PATH}`;

export const MANIFEST = {
  glose: 1,
  name: "Bogreolen",
  url: "https://bogreolen.github.io",
  branch: "main",
  posts: "src/_posts",
  postUrl: "/{year}/{month}/{day}/{slug}/",
};

export const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");
export const manifestFile = (manifest: unknown) => ({
  content: base64(JSON.stringify(manifest)),
  sha: "manifest-sha",
});

export interface Recorded {
  readonly method: string;
  readonly url: string;
  readonly query: string;
  readonly body: unknown;
}

export interface Answer {
  readonly status: number;
  readonly body: unknown;
}

export const NOT_FOUND: Answer = { status: 404, body: { message: "Not Found" } };

export const withWebsite = <A, E>(
  test: (website: {
    readonly service: Website["Service"];
    readonly answer: (method: string, url: string, ...answers: ReadonlyArray<Answer>) => void;
    readonly requests: ReadonlyArray<Recorded>;
    readonly online: ReadonlyArray<PublicationRecord>;
    readonly post: (overrides?: Partial<SitePost>) => SitePost;
    readonly status: Effect.Effect<WebsiteStatus>;
    readonly tick: (requests: number) => Effect.Effect<void>;
    readonly until: (requests: number) => Effect.Effect<void>;
  }) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
) =>
  Effect.gen(function* () {
    const dirs = yield* makeDirs;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.makeDirectory(dirs.dataDir, { recursive: true });
    yield* fs.writeFileString(
      path.join(dirs.dataDir, "github.json"),
      JSON.stringify({ login: "bogreolen", token: "gho_token" }),
    );
    const queues = new Map<string, Array<Answer>>();
    const requests: Array<Recorded> = [];
    const online: Array<PublicationRecord> = [];
    const made = yield* SubscriptionRef.make(0);
    const client = HttpClient.make((request: HttpClientRequest.HttpClientRequest, url) =>
      Effect.sync(() => {
        const target = `${url.origin}${url.pathname}`;
        const text =
          request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
        requests.push({
          method: request.method,
          url: target,
          query: url.search,
          body: text === "" ? null : JSON.parse(text),
        });
        const queue = queues.get(`${request.method} ${target}`) ?? [];
        const answer = queue.at(0) ?? NOT_FOUND;
        queue.splice(0, Number(queue.length > 1));
        return HttpClientResponse.fromWeb(
          request,
          new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
            status: answer.status,
            headers: { "content-type": "application/json" },
          }),
        );
      }).pipe(Effect.tap(() => SubscriptionRef.update(made, (count) => count + 1))),
    );
    const context = yield* Layer.build(
      layer.pipe(
        Layer.provideMerge(
          Layer.mergeAll(
            GitHub.layer.pipe(
              Layer.provide(
                Layer.mergeAll(
                  Layer.succeed(GitHubApi, {
                    clientId: "Ov23-test",
                    deviceCodeUrl: "https://github.test/login/device/code",
                    tokenUrl: "https://github.test/login/oauth/access_token",
                    apiUrl: API,
                    gitUrl: "https://github.test/",
                  }),
                  Layer.succeed(Browser, { open: () => Effect.void }),
                ),
              ),
            ),
            Settings.layer,
          ),
        ),
        Layer.provideMerge(Layer.succeed(HttpClient.HttpClient, client)),
        Layer.provide(ServerConfig.layerTest(dirs)),
      ),
    );
    const service = Context.get(context, Website);
    yield* Context.get(context, Settings.Settings).setSiteGitHub({
      repository: REPO,
      name: "Bogreolen",
      url: "https://bogreolen.github.io",
    });
    return yield* test({
      service,
      answer: (method, url, ...answers) => {
        queues.set(`${method} ${url}`, [...answers]);
      },
      requests,
      online,
      post: (overrides = {}) => ({
        id: "Why I stopped multitasking",
        title: "Why I stopped multitasking",
        date: "2026-12-03",
        markdown: "---\nlayout: post\n---\n\nDepth is a skill.\n",
        replace: false,
        previous: null,
        onOnline: (record) => Effect.sync(() => void online.push(record)),
        ...overrides,
      }),
      status: Stream.runHead(service.status).pipe(Effect.map(Option.getOrThrow)),
      until: (requests) =>
        SubscriptionRef.changes(made).pipe(
          Stream.filter((count) => count >= requests),
          Stream.runHead,
          Effect.asVoid,
        ),
      tick: (requests) =>
        TestClock.adjust("10 seconds").pipe(
          Effect.andThen(
            SubscriptionRef.changes(made).pipe(
              Stream.filter((count) => count >= requests),
              Stream.runHead,
            ),
          ),
          Effect.asVoid,
        ),
    });
  }).pipe(Effect.scoped);

export const ok = (body: unknown): Answer => ({ status: 200, body });

export const run = (status: string, conclusion: string | null) => ({
  workflow_runs: [
    {
      name: "Build and deploy",
      status,
      conclusion,
      html_url: `https://github.com/${REPO}/actions/runs/1`,
    },
  ],
});

export const created = (service: Website["Service"]) =>
  service.creation.pipe(
    Stream.filter(
      (creation): creation is Extract<WebsiteCreation, { _tag: "Created" | "NotCreated" }> =>
        creation._tag === "Created" || creation._tag === "NotCreated",
    ),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );

const decodeWritten = Schema.decodeUnknownSync(Schema.Struct({ content: Schema.String }));

export const decoded = (body: unknown): unknown =>
  JSON.parse(Buffer.from(decodeWritten(body).content, "base64").toString("utf8"));

export const ended = (service: Website["Service"]) =>
  service.status.pipe(
    Stream.filter((status) => status._tag === "Online" || status._tag === "NotOnline"),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );
