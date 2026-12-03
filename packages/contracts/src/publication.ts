import * as Schema from "effect/Schema";

import { WebLink } from "./source.ts";

export const PublicationRecord = Schema.Struct({
  date: Schema.String,
  file: Schema.NullOr(Schema.String),
  url: Schema.NullOr(Schema.String),
});
export type PublicationRecord = typeof PublicationRecord.Type;

export type PublishedElsewhereRecord = PublicationRecord & { readonly file: null };

export const isPublishedElsewhere = (
  published: PublicationRecord | null,
): published is PublishedElsewhereRecord => published !== null && published.file === null;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;

export const isDay = (value: string): boolean => {
  const match = DAY.exec(value);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

export const MarkPublished = Schema.Struct({
  id: Schema.String,
  date: Schema.String.pipe(Schema.check(Schema.makeFilter(isDay))),
  url: Schema.NullOr(WebLink),
});
export type MarkPublished = typeof MarkPublished.Type;

export class SiteFolderNotSet extends Schema.TaggedError<SiteFolderNotSet>()(
  "SiteFolderNotSet",
  {},
) {}

export class SiteFolderUnavailable extends Schema.TaggedError<SiteFolderUnavailable>()(
  "SiteFolderUnavailable",
  {
    path: Schema.String,
    reason: Schema.Literals(["not-absolute", "not-found", "not-bridgetown", "not-writable"]),
  },
) {}

export class PublicationExists extends Schema.TaggedError<PublicationExists>()(
  "PublicationExists",
  { file: Schema.String },
) {}

export class PublishedElsewhere extends Schema.TaggedError<PublishedElsewhere>()(
  "PublishedElsewhere",
  {},
) {}
