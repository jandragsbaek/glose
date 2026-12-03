import * as Schema from "effect/Schema";

import { PublicationRecord } from "./publication.ts";
import { postFileName, postSlug } from "./writing.ts";

export const SITE_MANIFEST = "glose-site.json";

const SEGMENT = /^[^/\\]+$/u;

export const isRepositoryFolder = (value: string): boolean =>
  value !== "" &&
  value.split("/").every((part) => SEGMENT.test(part) && part !== "." && part !== "..");

const RepositoryFolder = Schema.String.pipe(Schema.check(Schema.makeFilter(isRepositoryFolder)));

const SiteAddress = Schema.Trim.pipe(
  Schema.check(Schema.isPattern(/^https:\/\/[^\s/?#]+(?:\/[^\s?#]*)?$/u)),
);

const PostAddress = Schema.String.pipe(Schema.check(Schema.isPattern(/^\/[^\s]*$/u)));

const Branch = Schema.String.pipe(Schema.check(Schema.isPattern(/^[^\s~^:?*[\\]+$/u)));

export const SiteManifest = Schema.Struct({
  glose: Schema.Literal(1),
  name: Schema.Trim.pipe(Schema.check(Schema.isNonEmpty())),
  url: SiteAddress,
  branch: Schema.optionalKey(Branch),
  posts: RepositoryFolder,
  postUrl: PostAddress,
});
export type SiteManifest = typeof SiteManifest.Type;

export const WebsiteOnGitHub = Schema.Struct({
  repository: Schema.String,
  name: Schema.String,
  url: Schema.String,
});
export type WebsiteOnGitHub = typeof WebsiteOnGitHub.Type;

export const ChooseWebsite = Schema.Struct({ repository: Schema.String });
export type ChooseWebsite = typeof ChooseWebsite.Type;

export const WebsiteUnavailableReason = Schema.Literals([
  "not-chosen",
  "not-connected",
  "no-access",
  "not-set-up",
  "offline",
  "failed",
]);
export type WebsiteUnavailableReason = typeof WebsiteUnavailableReason.Type;

export class WebsiteUnavailable extends Schema.TaggedError<WebsiteUnavailable>()(
  "WebsiteUnavailable",
  { reason: WebsiteUnavailableReason },
) {}

const Dispatch = {
  id: Schema.String,
  title: Schema.String,
  site: Schema.String,
  url: Schema.String,
  sentAt: Schema.Number,
};

export const WebsiteStatus = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Building", Dispatch),
  Schema.TaggedStruct("Online", {
    ...Dispatch,
    onlineAt: Schema.Number,
    record: PublicationRecord,
  }),
  Schema.TaggedStruct("NotOnline", {
    ...Dispatch,
    reason: Schema.Literals(["build-failed", "timed-out"]),
    detail: Schema.String,
  }),
]);
export type WebsiteStatus = typeof WebsiteStatus.Type;

export const PublishOutcome = Schema.Union([
  Schema.TaggedStruct("Written", { record: PublicationRecord }),
  Schema.TaggedStruct("Sent", {}),
]);
export type PublishOutcome = typeof PublishOutcome.Type;

export const sitePostPath = (manifest: SiteManifest, date: string, title: string): string =>
  `${manifest.posts.replace(/\/+$/u, "")}/${postFileName(date, title)}`;

export const sitePostUrl = (manifest: SiteManifest, date: string, title: string): string => {
  const [year = "", month = "", day = ""] = date.split("-");
  const path = manifest.postUrl
    .replaceAll("{year}", year)
    .replaceAll("{month}", month)
    .replaceAll("{day}", day)
    .replaceAll("{slug}", postSlug(title));
  return `${manifest.url.replace(/\/+$/u, "")}${path}`;
};

export const sitePostFile = (repository: string, path: string): string =>
  `github.com/${repository}/${path}`;
