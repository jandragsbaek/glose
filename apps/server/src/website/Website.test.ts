import type { PublicationRecord, WebsiteStatus } from "@glose/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import { Browser } from "../chatgpt/Browser.ts";
import * as ServerConfig from "../config.ts";
import * as GitHub from "../github/GitHub.ts";
import { GitHubApi } from "../github/GitHubApi.ts";
import * as Settings from "../settings/Settings.ts";
import { makeDirs } from "../testkit/services.ts";
import { layer, type SitePost, Website } from "./Website.ts";

const API = "https://api.github.test";
const REPO = "bogreolen/bogreolen.github.io";
const CONTENTS = `${API}/repos/${REPO}/contents`;
const POST_PATH = "src/_posts/2026-12-03-why-i-stopped-multitasking.md";
const POST_URL = "https://bogreolen.github.io/2026/12/03/why-i-stopped-multitasking/";
const FILE = `github.com/${REPO}/${POST_PATH}`;

const MANIFEST = {
  glose: 1,
  name: "Bogreolen",
  url: "https://bogreolen.github.io",
  branch: "main",
  posts: "src/_posts",
  postUrl: "/{year}/{month}/{day}/{slug}/",
};

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");
const manifestFile = (manifest: unknown) => ({
  content: base64(JSON.stringify(manifest)),
  sha: "manifest-sha",
});

interface Recorded {
  readonly method: string;
  readonly url: string;
  readonly query: string;
  readonly body: unknown;
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

const NOT_FOUND: Answer = { status: 404, body: { message: "Not Found" } };

const withWebsite = <A, E>(
  test: (website: {
    readonly service: Website["Service"];
    readonly answer: (method: string, url: string, ...answers: ReadonlyArray<Answer>) => void;
    readonly requests: ReadonlyArray<Recorded>;
    readonly online: ReadonlyArray<PublicationRecord>;
    readonly post: (overrides?: Partial<SitePost>) => SitePost;
    readonly status: Effect.Effect<WebsiteStatus>;
    readonly tick: (requests: number) => Effect.Effect<void>;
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
          new Response(JSON.stringify(answer.body), {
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

const ok = (body: unknown): Answer => ({ status: 200, body });

const run = (status: string, conclusion: string | null) => ({
  workflow_runs: [
    {
      name: "Build and deploy",
      status,
      conclusion,
      html_url: `https://github.com/${REPO}/actions/runs/1`,
    },
  ],
});

const ended = (service: Website["Service"]) =>
  service.status.pipe(
    Stream.filter((status) => status._tag === "Online" || status._tag === "NotOnline"),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );

it.layer(NodeServices.layer)("Website", (it) => {
  it.effect("lists only the repositories that hold a usable glose-site.json", () =>
    withWebsite(({ service, answer }) =>
      Effect.gen(function* () {
        answer(
          "GET",
          `${API}/user/repos`,
          ok([
            { full_name: REPO, permissions: { push: true } },
            { full_name: "bogreolen/glose-vault", permissions: { push: true } },
            { full_name: "bogreolen/escape", permissions: { push: true } },
            { full_name: "someone/read-only-site", permissions: { push: false } },
          ]),
        );
        answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
        answer(
          "GET",
          `${API}/repos/bogreolen/escape/contents/glose-site.json`,
          ok(manifestFile({ ...MANIFEST, posts: "../outside" })),
        );
        answer(
          "GET",
          `${API}/repos/someone/read-only-site/contents/glose-site.json`,
          ok(manifestFile(MANIFEST)),
        );

        assert.deepStrictEqual(yield* service.sites, [
          { repository: REPO, name: "Bogreolen", url: "https://bogreolen.github.io" },
        ]);
        const missing = yield* service.choose("bogreolen/glose-vault").pipe(Effect.flip);
        assert.deepStrictEqual(
          [missing._tag, "reason" in missing ? missing.reason : null],
          ["WebsiteUnavailable", "not-set-up"],
        );
      }),
    ),
  );

  it.effect("sends a Blog post in one commit and records it once its address answers", () =>
    withWebsite(({ service, answer, requests, online, post, status, tick }) =>
      Effect.gen(function* () {
        answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
        answer(
          "PUT",
          `${CONTENTS}/${POST_PATH}`,
          ok({ commit: { sha: "commit-1" }, content: { sha: "blob-1" } }),
        );
        answer(
          "GET",
          `${API}/repos/${REPO}/actions/runs`,
          ok(run("in_progress", null)),
          ok(run("completed", "success")),
        );
        answer("GET", POST_URL, NOT_FOUND, ok("<html></html>"));

        yield* service.send(post());
        const put = requests.find((request) => request.method === "PUT");
        assert.deepStrictEqual(put?.body, {
          message: 'Publish "Why I stopped multitasking"',
          content: base64(post().markdown),
          branch: "main",
        });
        const building = yield* status;
        assert.deepStrictEqual(
          { ...building, sentAt: 0 },
          {
            _tag: "Building",
            id: "Why I stopped multitasking",
            title: "Why I stopped multitasking",
            site: "Bogreolen",
            url: POST_URL,
            sentAt: 0,
          },
        );

        yield* tick(4);
        assert.deepStrictEqual(online, []);
        yield* tick(6);
        assert.deepStrictEqual(online, []);
        yield* TestClock.adjust("10 seconds");
        assert.strictEqual((yield* ended(service))._tag, "Online");
        assert.deepStrictEqual(online, [{ date: "2026-12-03", file: FILE, url: POST_URL }]);
        const runs = requests.filter((request) => request.url.endsWith("/actions/runs"));
        assert.deepStrictEqual(
          runs.map((request) => request.query),
          ["?head_sha=commit-1", "?head_sha=commit-1"],
        );
      }),
    ),
  );

  it.effect(
    "says sent but not online when the build fails, and a retry updates the same file",
    () =>
      withWebsite(({ service, answer, online, post, status, tick }) =>
        Effect.gen(function* () {
          answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
          answer(
            "PUT",
            `${CONTENTS}/${POST_PATH}`,
            ok({ commit: { sha: "commit-1" }, content: { sha: "blob-1" } }),
          );
          answer("GET", `${API}/repos/${REPO}/actions/runs`, ok(run("completed", "failure")));

          yield* service.send(post());
          yield* tick(4);

          const failed = yield* ended(service);
          assert.strictEqual(failed._tag, "NotOnline");
          assert.include("detail" in failed ? failed.detail : "", "actions/runs/1");
          assert.deepStrictEqual(online, []);

          answer("GET", `${CONTENTS}/${POST_PATH}`, ok({ sha: "blob-1" }));
          yield* service.send(post());
          assert.strictEqual((yield* status)._tag, "Building");
        }),
      ),
  );

  it.effect("keeps waiting while GitHub cannot say how the build went", () =>
    withWebsite(({ service, answer, requests, post, status, tick }) =>
      Effect.gen(function* () {
        answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
        answer(
          "PUT",
          `${CONTENTS}/${POST_PATH}`,
          ok({ commit: { sha: "commit-1" }, content: { sha: "blob-1" } }),
        );
        answer("GET", `${API}/repos/${REPO}/actions/runs`, { status: 502, body: null });
        answer("GET", POST_URL, ok("<html></html>"));

        yield* service.send(post());
        yield* Effect.forEach([4, 5, 6, 7, 8, 9, 10, 11, 12, 13], tick, { discard: true });

        assert.strictEqual((yield* status)._tag, "Building");
        assert.isUndefined(requests.find((request) => request.url === POST_URL));
      }),
    ),
  );

  it.effect("asks before replacing a post Glose did not send, and updates its own", () =>
    withWebsite(({ service, answer, requests, post }) =>
      Effect.gen(function* () {
        answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
        answer("GET", `${CONTENTS}/${POST_PATH}`, ok({ sha: "old-sha" }));
        answer(
          "PUT",
          `${CONTENTS}/${POST_PATH}`,
          ok({ commit: { sha: "commit-2" }, content: { sha: "blob-2" } }),
        );

        const exists = yield* service.send(post()).pipe(Effect.flip);
        assert.deepStrictEqual(
          [exists._tag, "file" in exists ? exists.file : null],
          ["PublicationExists", POST_PATH],
        );
        assert.isUndefined(requests.find((request) => request.method === "PUT"));

        yield* service.send(post({ previous: FILE }));
        const put = requests.find((request) => request.method === "PUT");
        assert.deepInclude(put?.body, { sha: "old-sha" });
      }),
    ),
  );
});
