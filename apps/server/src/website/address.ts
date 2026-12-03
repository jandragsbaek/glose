import type { OwnAddress } from "@glose/contracts";
import * as Effect from "effect/Effect";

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

const addressDetail = (repository: string, domain: string, pages: Pages) => {
  const owner = repository.split("/")[0] ?? "";
  const bare = !domain.startsWith("www.");
  return [
    `Website: github.com/${repository}`,
    `Own address: ${domain}`,
    `Certificate: ${pages.https_certificate?.state ?? "not issued yet"}`,
    "",
    "1. Verify the domain on GitHub first: Settings → Pages → Add a domain (a TXT record).",
    "2. Add these DNS records where the domain was bought:",
    ...(bare
      ? [
          ...PAGES_A_RECORDS.map((ip) => `   A      @      ${ip}`),
          `   CNAME  www    ${owner.toLowerCase()}.github.io`,
        ]
      : [`   CNAME  ${domain.split(".")[0] ?? "www"}    ${owner.toLowerCase()}.github.io`]),
    "3. Remove old records for the same names, and use no wildcard (*) record.",
    "GitHub then issues the certificate, which can take up to a day.",
  ].join("\n");
};

const chosenSite = Effect.fn("Website.chosen")(function* (ctx: WebsiteContext) {
  const site = (yield* ctx.settings.get.pipe(Effect.mapError(() => unavailable("failed")))).settings
    .siteGitHub;
  return site ?? (yield* unavailable("not-chosen"));
});

export const address = Effect.fn("Website.address")(function* (ctx: WebsiteContext) {
  const { repository } = yield* chosenSite(ctx);
  const pages = yield* pagesOf(ctx, repository);
  const domain = pages?.cname ?? null;
  if (pages === null || domain === null) return { _tag: "None" } satisfies OwnAddress;
  if (!isSecure(pages)) {
    const detail = addressDetail(repository, domain, pages);
    return { _tag: "Waiting", domain, detail } satisfies OwnAddress;
  }
  if (pages.https_enforced !== true) {
    yield* rest(ctx, {
      method: "PUT",
      path: `/repos/${repoPath(repository)}/pages`,
      body: { https_enforced: true },
    }).pipe(Effect.ignore);
  }
  return { _tag: "Secure", domain, url: `https://${domain}/` } satisfies OwnAddress;
});

export const setAddress = Effect.fn("Website.setAddress")(function* (
  ctx: WebsiteContext,
  domain: string | null,
) {
  const { repository } = yield* chosenSite(ctx);
  const answer = yield* rest(ctx, {
    method: "PUT",
    path: `/repos/${repoPath(repository)}/pages`,
    body: { cname: domain },
  });
  if (answer.status === 403 || answer.status === 404) return yield* unavailable("no-access");
  if (answer.status !== 204 && answer.status !== 200) return yield* unavailable("failed");
  return yield* address(ctx);
});
