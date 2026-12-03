import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  API,
  CONTENTS,
  created,
  decoded,
  MANIFEST,
  manifestFile,
  NOT_FOUND,
  ok,
  POST_PATH,
  POST_URL,
  REPO,
  run,
  withWebsite,
} from "../testkit/website.ts";
import { PAGES_A_RECORDS, TEMPLATE } from "./Website.ts";

it.layer(NodeServices.layer)("Website: creating it and its own address", (it) => {
  it.effect("creates her website from the template, with her name, design and address", () =>
    withWebsite(({ service, answer, requests, until, tick }) =>
      Effect.gen(function* () {
        const made = `${API}/repos/bogreolen/bogreolen`;
        const address = "https://bogreolen.github.io/bogreolen/";
        answer("GET", `${API}/user`, ok({ login: "bogreolen" }));
        answer("POST", `${API}/repos/${TEMPLATE}/generate`, { status: 201, body: {} });
        answer(
          "GET",
          `${made}/contents/glose-site.json`,
          NOT_FOUND,
          ok(
            manifestFile({
              ...MANIFEST,
              name: "Min hjemmeside",
              url: "https://example.github.io/",
            }),
          ),
        );
        answer("POST", `${made}/pages`, { status: 201, body: {} });
        answer("GET", `${made}/pages`, ok({ html_url: address, cname: null }));
        answer(
          "PUT",
          `${made}/contents/glose-site.json`,
          ok({ commit: { sha: "setup-1" }, content: { sha: "blob-1" } }),
        );
        answer("GET", `${made}/actions/runs`, ok(run("completed", "success")));
        answer("GET", address, ok("<html></html>"));

        yield* service.create({ name: "Bogreolen", design: "koptisk" });
        yield* until(3);
        yield* TestClock.adjust("2 seconds");
        yield* service.creation.pipe(
          Stream.filter((creation) => creation._tag === "Creating" && creation.step === "building"),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
        );
        yield* tick(8);
        assert.deepStrictEqual(yield* created(service), {
          _tag: "Created",
          name: "Bogreolen",
          url: address,
        });

        const generate = requests.find((request) => request.url.endsWith("/generate"));
        assert.deepInclude(generate?.body, {
          owner: "bogreolen",
          name: "bogreolen",
          private: false,
        });
        const pages = requests.find(
          (request) => request.method === "POST" && request.url.endsWith("/pages"),
        );
        assert.deepStrictEqual(pages?.body, { build_type: "workflow" });
        const put = requests.find((request) => request.method === "PUT");
        assert.deepInclude(put?.body, { sha: "manifest-sha" });
        assert.deepStrictEqual(decoded(put?.body), {
          ...MANIFEST,
          name: "Bogreolen",
          url: address,
          design: "koptisk",
        });
        const runs = requests.filter((request) => request.url.endsWith("/actions/runs"));
        assert.deepStrictEqual(
          runs.map((request) => request.query),
          ["?head_sha=setup-1"],
        );
      }),
    ),
  );

  it.effect("says when the website's name is already taken on GitHub", () =>
    withWebsite(({ service, answer }) =>
      Effect.gen(function* () {
        answer("GET", `${API}/user`, ok({ login: "bogreolen" }));
        answer("POST", `${API}/repos/${TEMPLATE}/generate`, { status: 422, body: {} });

        yield* service.create({ name: "Bogreolen", design: "anbefaling" });
        const failed = yield* created(service);
        assert.strictEqual(failed._tag, "NotCreated");
        assert.strictEqual("problem" in failed ? failed.problem : null, "name-taken");
      }),
    ),
  );

  it.effect("sets her own address and calls it secure only once its certificate is ready", () =>
    withWebsite(({ service, answer, requests }) =>
      Effect.gen(function* () {
        const pages = `${API}/repos/${REPO}/pages`;
        const waiting = { cname: "bogreolen.dk", html_url: "http://bogreolen.dk/" };
        answer("PUT", pages, { status: 204, body: null });
        answer("GET", `${API}/repos/${REPO}`, ok({ default_branch: "main" }));
        const dispatches = `${API}/repos/${REPO}/actions/workflows/pages.yml/dispatches`;
        answer("POST", dispatches, { status: 204, body: null });
        answer(
          "GET",
          pages,
          ok({ ...waiting, https_certificate: { state: "authorization_pending" } }),
          ok({ ...waiting, https_enforced: false, https_certificate: { state: "approved" } }),
        );

        const set = yield* service.setAddress(REPO, "bogreolen.dk");
        assert.strictEqual(set._tag, "Waiting");
        const detail = "detail" in set ? set.detail : "";
        for (const ip of PAGES_A_RECORDS) assert.include(detail, ip);
        assert.match(detail, /CNAME +www\.bogreolen\.dk +bogreolen\.github\.io/u);
        const rebuilt = requests.find((request) => request.url === dispatches);
        assert.deepStrictEqual(rebuilt?.body, { ref: "main" });

        const other = yield* service.address("someone/else").pipe(Effect.flip);
        assert.strictEqual(other.reason, "not-chosen");
        assert.deepStrictEqual(yield* service.address(REPO), {
          _tag: "Secure",
          domain: "bogreolen.dk",
          url: "https://bogreolen.dk/",
        });
        const puts = requests.filter((request) => request.method === "PUT");
        assert.deepStrictEqual(
          puts.map((request) => request.body),
          [{ cname: "bogreolen.dk" }, { https_enforced: true }],
        );
      }),
    ),
  );

  it.effect("keeps sending to the old address until the new one has its certificate", () =>
    withWebsite(({ service, answer, post, status }) =>
      Effect.gen(function* () {
        const pages = `${API}/repos/${REPO}/pages`;
        const domain = { cname: "bogreolen.dk", html_url: "http://bogreolen.dk/" };
        answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
        answer(
          "PUT",
          `${CONTENTS}/${POST_PATH}`,
          ok({ commit: { sha: "commit-1" }, content: { sha: "blob-1" } }),
        );
        answer(
          "GET",
          pages,
          ok({ ...domain, https_certificate: { state: "authorization_pending" } }),
          ok({ ...domain, https_certificate: { state: "approved" } }),
        );

        yield* service.send(post());
        const first = yield* status;
        assert.strictEqual(first._tag === "Building" ? first.url : null, POST_URL);

        answer("GET", `${CONTENTS}/${POST_PATH}`, ok({ sha: "blob-1" }));
        yield* service.send(post());
        const now = yield* status;
        assert.strictEqual(
          now._tag === "Building" ? now.url : null,
          "https://bogreolen.dk/2026/12/03/why-i-stopped-multitasking/",
        );
      }),
    ),
  );

  it.effect("gives a subdomain one CNAME record, and never the bare domain's records", () =>
    withWebsite(({ service, answer }) =>
      Effect.gen(function* () {
        const pages = `${API}/repos/${REPO}/pages`;
        answer("PUT", pages, { status: 204, body: null });
        answer(
          "GET",
          pages,
          ok({ cname: "blog.bogreolen.dk", https_certificate: { state: "new" } }),
        );
        answer("GET", `${API}/repos/${REPO}`, ok({ default_branch: "main" }));
        answer("POST", `${API}/repos/${REPO}/actions/workflows/pages.yml/dispatches`, {
          status: 204,
          body: null,
        });

        const set = yield* service.setAddress(REPO, "blog.bogreolen.dk");
        const detail = "detail" in set ? set.detail : "";
        assert.match(detail, /CNAME +blog\.bogreolen\.dk +bogreolen\.github\.io/u);
        for (const ip of PAGES_A_RECORDS) assert.notInclude(detail, ip);
      }),
    ),
  );

  it.effect("counts a Blog post as online once built while the new domain has no certificate", () =>
    withWebsite(({ service, answer, requests, post, tick }) =>
      Effect.gen(function* () {
        answer("GET", `${CONTENTS}/glose-site.json`, ok(manifestFile(MANIFEST)));
        answer(
          "PUT",
          `${CONTENTS}/${POST_PATH}`,
          ok({ commit: { sha: "commit-1" }, content: { sha: "blob-1" } }),
        );
        answer(
          "GET",
          `${API}/repos/${REPO}/pages`,
          ok({
            cname: "bogreolen.dk",
            html_url: "http://bogreolen.dk/",
            https_certificate: { state: "authorization_pending" },
          }),
        );
        answer("GET", `${API}/repos/${REPO}/actions/runs`, ok(run("completed", "success")));

        yield* service.send(post());
        yield* tick(5);
        const done = yield* service.status.pipe(
          Stream.filter((status) => status._tag === "Online" || status._tag === "NotOnline"),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
        );
        assert.strictEqual(done._tag, "Online");
        assert.isUndefined(requests.find((request) => request.url === POST_URL));
      }),
    ),
  );
});
