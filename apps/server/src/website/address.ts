import type { OwnAddress } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  isSecure,
  type Pages,
  pagesOf,
  repoPath,
  rest,
  unavailable,
  type WebsiteContext,
} from "./remote.ts";

export const PAGES_A_RECORDS = [
  "185.199.108.153",
  "185.199.109.153",
  "185.199.110.153",
  "185.199.111.153",
] as const;

export const PAGES_WORKFLOW = "pages.yml";

const decodeRepo = Schema.decodeUnknownEffect(Schema.Struct({ default_branch: Schema.String }));

const record = (type: string, name: string, value: string) =>
  `   ${type.padEnd(6)} ${name.padEnd(28)} ${value}`;

const dnsRecords = (domain: string, owner: string) => {
  const target = `${owner.toLowerCase()}.github.io`;
  const labels = domain.split(".");
  const apexRecords = (apex: string) => PAGES_A_RECORDS.map((ip) => record("A", apex, ip));
  if (labels.length === 2) {
    return [...apexRecords(domain), record("CNAME", `www.${domain}`, target)];
  }
  if (labels[0] === "www" && labels.length === 3) {
    return [record("CNAME", domain, target), ...apexRecords(labels.slice(1).join("."))];
  }
  return [record("CNAME", domain, target)];
};

interface Waiting {
  readonly repository: string;
  readonly domain: string;
  readonly pages: Pages;
  readonly note: string;
}

const addressDetail = ({ repository, domain, pages, note }: Waiting) =>
  [
    `Website: github.com/${repository}`,
    `Own address: ${domain}`,
    `Certificate: ${pages.https_certificate?.state ?? "not issued yet"}${note}`,
    "",
    "1. Verify the domain on GitHub first: Settings → Pages → Add a domain (a TXT record).",
    "2. Add these DNS records where the domain was bought:",
    ...dnsRecords(domain, repository.split("/")[0] ?? ""),
    "3. Remove old records for the same names, and use no wildcard (*) record.",
    "GitHub then issues the certificate, which can take up to a day.",
  ].join("\n");

const chosenSite = Effect.fn("Website.chosen")(function* (ctx: WebsiteContext, repository: string) {
  const site = (yield* ctx.settings.get.pipe(Effect.mapError(() => unavailable("failed")))).settings
    .siteGitHub;
  if (site?.repository !== repository) return yield* unavailable("not-chosen");
  return site;
});

const enforced = (ctx: WebsiteContext, repository: string, pages: Pages) =>
  pages.https_enforced === true
    ? Effect.succeed(true)
    : rest(ctx, {
        method: "PUT",
        path: `/repos/${repoPath(repository)}/pages`,
        body: { https_enforced: true },
      }).pipe(
        Effect.map((answer) => answer.status === 204 || answer.status === 200),
        Effect.orElseSucceed(() => false),
      );

export const address = Effect.fn("Website.address")(function* (
  ctx: WebsiteContext,
  repository: string,
) {
  yield* chosenSite(ctx, repository);
  const pages = yield* pagesOf(ctx, repository);
  const domain = pages?.cname ?? null;
  if (pages === null || domain === null) return { _tag: "None" } satisfies OwnAddress;
  if (isSecure(pages) && (yield* enforced(ctx, repository, pages))) {
    return { _tag: "Secure", domain, url: `https://${domain}/` } satisfies OwnAddress;
  }
  const note = isSecure(pages) ? " (https is not enforced yet; Glose tries again)" : "";
  const detail = addressDetail({ repository, domain, pages, note });
  return { _tag: "Waiting", domain, detail } satisfies OwnAddress;
});

const rebuild = Effect.fn("Website.rebuild")(function* (ctx: WebsiteContext, repository: string) {
  const repo = yield* rest(ctx, { method: "GET", path: `/repos/${repoPath(repository)}` });
  const { default_branch: ref } = yield* decodeRepo(repo.body).pipe(
    Effect.mapError(() => unavailable("failed")),
  );
  const answer = yield* rest(ctx, {
    method: "POST",
    path: `/repos/${repoPath(repository)}/actions/workflows/${PAGES_WORKFLOW}/dispatches`,
    body: { ref },
  });
  if (answer.status !== 204) {
    yield* Effect.logWarning(`GitHub answered ${answer.status} when rebuilding ${repository}`);
  }
});

export const setAddress = Effect.fn("Website.setAddress")(function* (
  ctx: WebsiteContext,
  repository: string,
  domain: string | null,
) {
  yield* chosenSite(ctx, repository);
  const answer = yield* rest(ctx, {
    method: "PUT",
    path: `/repos/${repoPath(repository)}/pages`,
    body: { cname: domain },
  });
  if (answer.status === 403 || answer.status === 404) return yield* unavailable("no-access");
  if (answer.status !== 204 && answer.status !== 200) return yield* unavailable("failed");
  yield* rebuild(ctx, repository).pipe(
    Effect.catch((error) => Effect.logWarning("Could not rebuild the website", error.reason)),
  );
  return yield* address(ctx, repository);
});
