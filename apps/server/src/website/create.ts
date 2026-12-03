import {
  type CreateWebsite,
  type CreationProblem,
  type CreationStep,
  postSlug,
  SITE_MANIFEST,
  type SiteManifest,
  type WebsiteUnavailable,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { RestAnswer, RestRequest } from "../github/GitHub.ts";
import {
  decodeCommitted,
  decodeContents,
  decodeManifestJson,
  decodeUser,
  liveAddress,
  pagesOf,
  repoPath,
  rest,
  siteOf,
  untilOnline,
  type WebsiteContext,
} from "./remote.ts";

export const COPY_POLL = Duration.seconds(2);
export const COPY_GIVE_UP = Duration.minutes(2);

export const TEMPLATE = "jandragsbaek/glose-website";

class NotCreated extends Data.TaggedError("NotCreated")<{
  readonly problem: CreationProblem;
  readonly detail: string;
}> {}

const notCreated = (problem: CreationProblem, detail = "") => new NotCreated({ problem, detail });

const problemOf = (error: WebsiteUnavailable): CreationProblem => {
  if (error.reason === "not-connected") return "not-connected";
  if (error.reason === "offline") return "offline";
  return error.reason === "no-access" ? "no-access" : "failed";
};

const creationRest = (ctx: WebsiteContext, request: RestRequest) =>
  rest(ctx, request).pipe(Effect.mapError((error) => notCreated(problemOf(error))));

const refusedWith = (what: string, answer: RestAnswer) =>
  notCreated("failed", `GitHub answered ${answer.status} when ${what}.`);

const loginOf = Effect.fn("Website.login")(function* (ctx: WebsiteContext) {
  const answer = yield* creationRest(ctx, { method: "GET", path: "/user" });
  if (answer.status !== 200) return yield* refusedWith("asked who is signed in", answer);
  return (yield* decodeUser(answer.body).pipe(Effect.mapError(() => notCreated("failed")))).login;
});

const copied = Effect.fn("Website.copied")(function* (ctx: WebsiteContext, repository: string) {
  const start = yield* Clock.currentTimeMillis;
  for (;;) {
    const answer = yield* creationRest(ctx, {
      method: "GET",
      path: `/repos/${repoPath(repository)}/contents/${SITE_MANIFEST}`,
    });
    if (answer.status === 200) {
      const file = yield* decodeContents(answer.body).pipe(
        Effect.mapError(() => notCreated("failed", `${TEMPLATE} has no usable ${SITE_MANIFEST}.`)),
      );
      const manifest = yield* decodeManifestJson(
        Buffer.from(file.content, "base64").toString("utf8"),
      ).pipe(
        Effect.mapError(() => notCreated("failed", `${TEMPLATE} has no usable ${SITE_MANIFEST}.`)),
      );
      return { manifest, sha: file.sha };
    }
    if (answer.status !== 404) return yield* refusedWith(`reading ${SITE_MANIFEST}`, answer);
    if ((yield* Clock.currentTimeMillis) - start >= Duration.toMillis(COPY_GIVE_UP)) {
      return yield* notCreated(
        "timed-out",
        `GitHub did not finish copying ${TEMPLATE} to ${repository} within ${Duration.format(COPY_GIVE_UP)}.`,
      );
    }
    yield* Effect.sleep(COPY_POLL);
  }
});

interface Creating {
  readonly ctx: WebsiteContext;
  readonly input: CreateWebsite;
  readonly shown: { url: string; made: string | null };
}

const BEFORE_COPY: ReadonlySet<CreationProblem> = new Set(["not-connected", "offline"]);

const at = ({ ctx, input, shown }: Creating, step: CreationStep) =>
  SubscriptionRef.set(ctx.creation, { _tag: "Creating", name: input.name, url: shown.url, step });

const copyTemplate = Effect.fn("Website.copyTemplate")(function* (
  creating: Creating,
  login: string,
) {
  const { ctx, input } = creating;
  const name = postSlug(input.name);
  const repository = `${login}/${name}`;
  creating.shown.url = `https://${login.toLowerCase()}.github.io/${name}/`;
  yield* at(creating, "copying");
  const made = yield* creationRest(ctx, {
    method: "POST",
    path: `/repos/${repoPath(TEMPLATE)}/generate`,
    body: {
      owner: login,
      name,
      description: `${input.name}, made with Glose`,
      include_all_branches: false,
      private: false,
    },
  });
  if (made.status === 422) {
    return yield* notCreated("name-taken", `${repository} already exists on GitHub.`);
  }
  if (made.status === 404) return yield* notCreated("no-template", `${TEMPLATE} was not found.`);
  if (made.status === 403) return yield* notCreated("no-access");
  if (made.status !== 201) return yield* refusedWith(`copying ${TEMPLATE}`, made);
  creating.shown.made = repository;
  return repository;
});

const turnOn = Effect.fn("Website.turnOn")(function* (creating: Creating, repository: string) {
  const { ctx } = creating;
  yield* at(creating, "turning-on");
  const pages = yield* creationRest(ctx, {
    method: "POST",
    path: `/repos/${repoPath(repository)}/pages`,
    body: { build_type: "workflow" },
  });
  if (pages.status !== 201 && pages.status !== 409) {
    return yield* refusedWith("turning on GitHub Pages", pages);
  }
  const served = yield* pagesOf(ctx, repository).pipe(Effect.orElseSucceed(() => null));
  return liveAddress(served) ?? creating.shown.url;
});

const writeManifest = Effect.fn("Website.writeManifest")(function* (
  creating: Creating,
  repository: string,
  template: { readonly manifest: SiteManifest; readonly sha: string },
) {
  const { ctx, input, shown } = creating;
  const manifest: SiteManifest = {
    ...template.manifest,
    name: input.name,
    url: shown.url,
    design: input.design,
  };
  const written = yield* creationRest(ctx, {
    method: "PUT",
    path: `/repos/${repoPath(repository)}/contents/${SITE_MANIFEST}`,
    body: {
      message: "Set up the website with Glose",
      content: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8").toString("base64"),
      sha: template.sha,
    },
  });
  if (written.status !== 200 && written.status !== 201) {
    return yield* refusedWith(`writing ${SITE_MANIFEST}`, written);
  }
  const commit = yield* decodeCommitted(written.body).pipe(
    Effect.mapError(() => notCreated("failed")),
  );
  yield* ctx.settings
    .setSiteGitHub(siteOf(repository, manifest))
    .pipe(Effect.mapError((error) => notCreated("failed", error.detail)));
  return commit.commit.sha;
});

const create = Effect.fn("Website.create")(function* (creating: Creating) {
  const { ctx, input, shown } = creating;
  yield* at(creating, "copying");
  const repository = yield* copyTemplate(creating, yield* loginOf(ctx));
  const template = yield* copied(ctx, repository);
  shown.url = yield* turnOn(creating, repository);
  const sha = yield* writeManifest(creating, repository, template);
  yield* at(creating, "building");
  const outcome = yield* untilOnline(ctx, { repository, sha, url: shown.url, probe: true });
  if (outcome.kind !== "online") return yield* notCreated(outcome.kind, outcome.detail);
  return yield* SubscriptionRef.set(ctx.creation, {
    _tag: "Created",
    name: input.name,
    url: shown.url,
  });
});

const notCreatedState = (creating: Creating, error: NotCreated) => {
  const { made } = creating.shown;
  const stopped = made !== null && BEFORE_COPY.has(error.problem);
  return SubscriptionRef.set(creating.ctx.creation, {
    _tag: "NotCreated",
    name: creating.input.name,
    url: creating.shown.url,
    problem: stopped ? "failed" : error.problem,
    detail: stopped
      ? `${made} was made on GitHub, but Glose stopped before it was set up.`
      : error.detail,
  });
};

export const startCreating = (ctx: WebsiteContext, input: CreateWebsite) => {
  const creating: Creating = { ctx, input, shown: { url: "", made: null } };
  const run = create(creating).pipe(Effect.catch((error) => notCreatedState(creating, error)));
  return at(creating, "copying").pipe(
    Effect.andThen(FiberHandle.run(ctx.creating, run)),
    Effect.asVoid,
  );
};
