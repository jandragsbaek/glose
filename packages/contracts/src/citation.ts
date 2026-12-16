import { absurd } from "effect";

import { isTimestamp } from "./video.ts";
import type { CitationStyle, CitedSource } from "./writing.ts";

const hasOwnTextKind = (source: CitedSource) =>
  source.kind === "article" || source.kind === "lesson";

const isVideo = (source: CitedSource) => source.kind === "video";

export const citedYear = (source: CitedSource): number | null =>
  source.editionYear ?? source.firstPublished;

const authorName = (source: CitedSource) =>
  [source.givenName, source.familyName].filter((part) => part !== null).join(" ");

const initials = (given: string | null) =>
  given === null
    ? null
    : given
        .split(/[\s-]+/u)
        .filter((part) => part !== "")
        .map((part) => `${Array.from(part)[0] ?? ""}.`)
        .join(" ");

const yearText = (source: CitedSource) => String(citedYear(source) ?? "n.d.");

const PARAGRAPH = /^¶\s*(\S.*)$/u;

const locationText = (source: CitedSource, page: string, style: CitationStyle | "note") => {
  if (isVideo(source) && isTimestamp(page)) return page;
  const paragraph = PARAGRAPH.exec(page)?.[1];
  if (paragraph === undefined) return style === "apa" || style === "harvard" ? `p. ${page}` : page;
  return style === "apa" || style === "harvard" ? `para. ${paragraph}` : `par. ${paragraph}`;
};

const textCitation = (source: CitedSource, page: string | null) => {
  const container = source.container == null ? "" : ` *${source.container}*`;
  const location = page === null ? "" : `, ${locationText(source, page, "note")}`;
  return `${authorName(source)}, “${source.title},”${container} (${yearText(source)})${location}.`;
};

const videoCitation = (source: CitedSource, page: string | null) => {
  const channel = source.container == null ? "" : ` ${source.container},`;
  const location = page === null ? "" : `, ${locationText(source, page, "note")}`;
  const url = source.url == null ? "" : ` ${source.url}`;
  return `${authorName(source)}, “${source.title},”${channel} YouTube video (${yearText(source)})${location}.${url}`;
};

export const noteCitation = (source: CitedSource, page: string | null): string => {
  if (isVideo(source)) return videoCitation(source, page);
  if (hasOwnTextKind(source)) return textCitation(source, page);
  const translated = source.translator === null ? "" : `, trans. ${source.translator}`;
  const edition = source.edition === null ? "" : `, ${source.edition} ed.`;
  const facts = [source.publisher, yearText(source)].filter((part) => part !== null).join(", ");
  const location = page === null ? "" : `, ${page}`;
  return `${authorName(source)}, *${source.title}*${translated}${edition} (${facts})${location}.`;
};

export const shortCitation = (
  source: CitedSource,
  page: string | null,
  style: CitationStyle,
): string => {
  switch (style) {
    case "apa":
      return `${source.familyName}, ${yearText(source)}${page === null ? "" : `, ${locationText(source, page, style)}`}`;
    case "harvard":
      return `${source.familyName} ${yearText(source)}${page === null ? "" : `, ${locationText(source, page, style)}`}`;
    case "chicago":
      return `${source.familyName} ${yearText(source)}${page === null ? "" : `, ${locationText(source, page, style)}`}`;
    default:
      return absurd(style);
  }
};

const textEntry = (source: CitedSource, style: CitationStyle): string => {
  const container = source.container == null ? "" : ` *${source.container}*.`;
  const url = source.url == null ? "" : ` ${source.url}`;
  if (style === "chicago") {
    const name =
      source.givenName === null ? source.familyName : `${source.familyName}, ${source.givenName}`;
    const where = source.container == null ? "" : ` *${source.container}*,`;
    return `${name}. “${source.title}.”${where} ${yearText(source)}.${url}`;
  }
  const given = initials(source.givenName);
  const name = given === null ? source.familyName : `${source.familyName}, ${given}`;
  const year = style === "apa" ? ` (${yearText(source)}).` : ` (${yearText(source)})`;
  return `${name}${year} ${source.title}.${container}${url}`;
};

const videoEntry = (source: CitedSource, style: CitationStyle): string => {
  const url = source.url == null ? "" : ` ${source.url}`;
  if (style === "chicago") {
    const name =
      source.givenName === null ? source.familyName : `${source.familyName}, ${source.givenName}`;
    const channel = source.container == null ? "" : ` ${source.container},`;
    return `${name}. “${source.title}.”${channel} ${yearText(source)}. YouTube video.${url}`;
  }
  const given = initials(source.givenName);
  const name = given === null ? source.familyName : `${source.familyName}, ${given}`;
  const year = style === "apa" ? ` (${yearText(source)}).` : ` (${yearText(source)})`;
  if (style === "apa") return `${name}${year} *${source.title}* [Video]. YouTube.${url}`;
  const channel = source.container == null ? "" : ` ${source.container}.`;
  const address = source.url == null ? "" : ` Available at: ${source.url}`;
  return `${name}${year} *${source.title}* [Video].${channel}${address}`;
};

export const bibliographyEntry = (source: CitedSource, style: CitationStyle): string => {
  if (isVideo(source)) return videoEntry(source, style);
  if (hasOwnTextKind(source)) return textEntry(source, style);
  const publisher = source.publisher === null ? "" : ` ${source.publisher}.`;
  switch (style) {
    case "apa":
    case "harvard": {
      const given = initials(source.givenName);
      const name = given === null ? source.familyName : `${source.familyName}, ${given}`;
      const year = style === "apa" ? ` (${yearText(source)}).` : ` (${yearText(source)})`;
      return `${name}${year} *${source.title}*.${publisher}`;
    }
    case "chicago": {
      const name =
        source.givenName === null ? source.familyName : `${source.familyName}, ${source.givenName}`;
      const facts = [source.publisher, yearText(source)].filter((part) => part !== null);
      return `${name}. *${source.title}*. ${facts.join(", ")}.`;
    }
    default:
      return absurd(style);
  }
};
