import {
  isPageNumber,
  type Language,
  linkKey,
  MARKDOWN_CODE,
  oneLine,
  parseWikilink,
  WIKILINK,
} from "@glose/contracts";
import * as Yaml from "yaml";

import { pageValue } from "./noteFile.ts";
import { FRONTMATTER, isObject, parseYaml } from "./sourceFile.ts";

export interface PassageFile {
  readonly source: string;
  readonly page: string | null;
  readonly words: string;
  readonly yourWords: string;
  readonly created: string | null;
}

const field = (values: unknown, key: string): unknown =>
  isObject(values) ? values[key] : undefined;

const text = (value: unknown): string | null => {
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
};

const sourceName = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const wikilink = /^\s*\[\[([^[\]\n]+)\]\]\s*$/u.exec(value);
  const name = wikilink === null ? value.trim() : parseWikilink(wikilink[1] ?? "").target;
  return name === "" ? null : name;
};

const quoted = (words: string): string =>
  words
    .replaceAll(/\r\n?/gu, "\n")
    .trim()
    .split("\n")
    .map((line) => (line.trim() === "" ? ">" : `> ${line.trim()}`))
    .join("\n");

export const renderPassageFile = (passage: PassageFile): string => {
  const frontmatter = new Yaml.Document({
    glose: "passage",
    source: `[[${passage.source}]]`,
    ...(passage.page === null ? {} : { page: pageValue(passage.page) }),
    ...(passage.created === null ? {} : { created: passage.created }),
  });
  const mine = passage.yourWords.replaceAll(/\r\n?/gu, "\n").trim();
  return `---\n${frontmatter.toString()}---\n\n${quoted(passage.words)}\n${mine === "" ? "" : `\n${mine}\n`}`;
};

const createdOf = (value: unknown): string | null => {
  if (typeof value === "string") return value;
  return value instanceof Date ? value.toISOString().slice(0, 10) : null;
};

export const parsePassageFile = (markdown: string): PassageFile | null => {
  const match = FRONTMATTER.exec(markdown);
  if (match === null) return null;
  const frontmatter = parseYaml(match[1] ?? "");
  if (field(frontmatter, "glose") !== "passage") return null;
  const source = sourceName(field(frontmatter, "source"));
  if (source === null) return null;
  const lines = (match[2] ?? "").replaceAll(/\r\n?/gu, "\n").replace(/^\n+/u, "").split("\n");
  const quote: Array<string> = [];
  let index = 0;
  for (; index < lines.length && /^\s*>/u.test(lines[index] ?? ""); index++) {
    quote.push((lines[index] ?? "").replace(/^\s*>\s?/u, ""));
  }
  return {
    source,
    page: text(field(frontmatter, "page")),
    words: quote.join("\n").trim(),
    yourWords: lines.slice(index).join("\n").trim(),
    created: createdOf(field(frontmatter, "created")),
  };
};

export const linkedNames = (markdown: string): ReadonlySet<string> =>
  new Set(
    Array.from(markdown.replace(MARKDOWN_CODE, "").matchAll(WIKILINK), (found) =>
      linkKey(parseWikilink(found[1] ?? "").target),
    ),
  );

const FOOTNOTE = /^(\[\^[^\]\s]+\]:[ \t]*)(.*)$/u;

export const refreshFootnotes = (markdown: string, passage: string, cite: string): string =>
  markdown
    .split("\n")
    .map((line) => {
      const found = FOOTNOTE.exec(line.replace(/\r$/u, ""));
      if (found === null || !linkedNames(found[2] ?? "").has(linkKey(passage))) return line;
      return `${found[1]}${cite}${line.endsWith("\r") ? "\r" : ""}`;
    })
    .join("\n");

const PAGE: Record<Language, string> = { en: "p.", da: "s." };

const citeLabel = (id: string, page: string | null, language: Language): string => {
  if (page === null) return id;
  return isPageNumber(page) ? `${PAGE[language]} ${page}` : page;
};

export interface Cited {
  readonly id: string;
  readonly page: string | null;
  readonly words: string;
}

export const passageCite = ({ id, page, words }: Cited, language: Language): string => {
  const label = citeLabel(id, page, language);
  return `“${oneLine(words).replaceAll(/[[\]]/gu, (bracket) => `\\${bracket}`)}” [[${id}|${label}]]`;
};
