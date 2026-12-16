import * as Schema from "effect/Schema";

import { PublicationRecord } from "./publication.ts";
import { trimEndWhere } from "./trim.ts";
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

export const SITE_DESIGNS = ["anbefaling", "klaedebind", "koptisk"] as const;
export const SiteDesign = Schema.Literals(SITE_DESIGNS);
export type SiteDesign = typeof SiteDesign.Type;

const SiteName = Schema.Trim.pipe(Schema.check(Schema.isNonEmpty()));

export const SiteManifest = Schema.Struct({
  glose: Schema.Literal(1),
  name: SiteName,
  url: SiteAddress,
  branch: Schema.optionalKey(Branch),
  posts: RepositoryFolder,
  postUrl: PostAddress,
  design: Schema.optionalKey(SiteDesign),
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

export const CreateWebsite = Schema.Struct({ name: SiteName, design: SiteDesign });
export type CreateWebsite = typeof CreateWebsite.Type;

export const CreationStep = Schema.Literals(["copying", "turning-on", "building"]);
export type CreationStep = typeof CreationStep.Type;

export const CreationProblem = Schema.Literals([
  "name-taken",
  "no-template",
  "not-connected",
  "no-access",
  "offline",
  "build-failed",
  "timed-out",
  "failed",
]);
export type CreationProblem = typeof CreationProblem.Type;

const Creating = { name: Schema.String, url: Schema.String };

export const WebsiteCreation = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Creating", { ...Creating, step: CreationStep }),
  Schema.TaggedStruct("Created", Creating),
  Schema.TaggedStruct("NotCreated", {
    ...Creating,
    problem: CreationProblem,
    detail: Schema.String,
  }),
]);
export type WebsiteCreation = typeof WebsiteCreation.Type;

const HOST =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/u;

export const domainOf = (typed: string): string | null => {
  const [withDot = ""] = typed
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//u, "")
    .split(/[/?#]/u, 1);
  const host = withDot.replace(/\.$/u, "");
  // nosemgrep: detect-redos -- linear: each label ends with a ".", and the look-ahead caps it at 253.
  return HOST.test(host) && !host.endsWith(".github.io") ? host : null;
};

export const DomainName = Schema.String.pipe(
  Schema.check(Schema.makeFilter((value: string) => domainOf(value) === value)),
);

export const OwnAddressOf = Schema.Struct({ repository: Schema.String });
export type OwnAddressOf = typeof OwnAddressOf.Type;

export const SetOwnAddress = Schema.Struct({ repository: Schema.String, domain: DomainName });
export type SetOwnAddress = typeof SetOwnAddress.Type;

export const OwnAddress = Schema.Union([
  Schema.TaggedStruct("None", {}),
  Schema.TaggedStruct("Waiting", { domain: Schema.String, detail: Schema.String }),
  Schema.TaggedStruct("Secure", { domain: Schema.String, url: Schema.String }),
]);
export type OwnAddress = typeof OwnAddress.Type;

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

const withoutTrailingSlashes = (text: string) => trimEndWhere(text, (char) => char === "/");

export const sitePostPath = (manifest: SiteManifest, date: string, title: string): string =>
  `${withoutTrailingSlashes(manifest.posts)}/${postFileName(date, title)}`;

export const sitePostUrl = (manifest: SiteManifest, date: string, title: string): string => {
  const [year = "", month = "", day = ""] = date.split("-");
  const path = manifest.postUrl
    .replaceAll("{year}", year)
    .replaceAll("{month}", month)
    .replaceAll("{day}", day)
    .replaceAll("{slug}", postSlug(title));
  return `${withoutTrailingSlashes(manifest.url)}${path}`;
};

export const sitePostFile = (repository: string, path: string): string =>
  `github.com/${repository}/${path}`;
