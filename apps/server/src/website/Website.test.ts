import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import {
  API,
  CONTENTS,
  ended,
  FILE,
  MANIFEST,
  manifestFile,
  NOT_FOUND,
  ok,
  POST_PATH,
  POST_URL,
  REPO,
  run,
  base64,
  withWebsite,
} from "../testkit/website.ts";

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

        yield* tick(5);
        assert.deepStrictEqual(online, []);
        yield* tick(7);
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
          yield* tick(5);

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
        yield* Effect.forEach([5, 6, 7, 8, 9, 10, 11, 12, 13, 14], tick, { discard: true });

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
