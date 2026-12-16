import {
  type Article,
  type ArticleUnit,
  GLOSE_NOTE,
  type Inline,
  plainOf,
} from "./articleInline.ts";
import { absurd } from "effect";

import { parseArticle } from "./article.ts";
import { isSpace, trimWhere } from "./trim.ts";

export type PassageEdit =
  | { readonly _tag: "Edited"; readonly markdown: string; readonly passage: string | null }
  | { readonly _tag: "Refused"; readonly reason: "not-found" | "empty" | "overlap" };

interface Piece {
  readonly inline: Inline;
  readonly start: number;
  readonly end: number;
}

const piecesOf = (unit: ArticleUnit): Piece[] => {
  let at = 0;
  return unit.inlines.map((inline) => {
    const length = plainOf([inline]).length;
    const piece = { inline, start: at, end: at + length };
    at += length;
    return piece;
  });
};

const inWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}'’-]/u.test(char);

const nextGloseLabel = (footnotes: ReadonlyMap<string, string>) => {
  let number = 1;
  while (footnotes.has(`${GLOSE_NOTE}${number}`)) number++;
  return `${GLOSE_NOTE}${number}`;
};

const insertAt = (text: string, at: number, insert: string) =>
  text.slice(0, at) + insert + text.slice(at);

const removeAt = (text: string, at: number, length: number) =>
  text.slice(0, at) + text.slice(at + length);

const rawAt = (unit: ArticleUnit, at: number) => {
  const raw = unit.rawOf[at];
  if (raw === undefined) throw new RangeError(`Paragraph ${unit.n} has no offset ${at}`);
  return raw;
};

export interface PassageStretch {
  readonly paragraph: number;
  readonly start: number;
  readonly end: number;
}

const wholeWordsOf = (plain: string, start: number, end: number) => {
  let from = Math.max(0, Math.min(start, end));
  let to = Math.min(plain.length, Math.max(start, end));
  while (from < to && /\s/u.test(plain.charAt(from))) from++;
  while (to > from && /\s/u.test(plain.charAt(to - 1))) to--;
  if (from >= to) return null;
  while (from > 0 && inWord(plain[from - 1]) && inWord(plain[from])) from--;
  while (to < plain.length && inWord(plain[to - 1]) && inWord(plain[to])) to++;
  return from < to ? { from, to } : null;
};

export const markPassage = (markdown: string, stretch: PassageStretch): PassageEdit => {
  const { paragraph: n, start, end } = stretch;
  const article = parseArticle(markdown);
  const unit = article.units[n - 1];
  if (unit === undefined) return { _tag: "Refused", reason: "not-found" };
  const words = wholeWordsOf(unit.plain, start, end);
  if (words === null) return { _tag: "Refused", reason: "empty" };
  const { from, to } = words;
  const pieces = piecesOf(unit);
  const touched = pieces.filter((piece) => piece.end > from && piece.start < to);
  if (touched.some((piece) => piece.inline.kind === "highlight")) {
    return { _tag: "Refused", reason: "overlap" };
  }
  const first = touched[0];
  const last = touched.at(-1);
  if (first === undefined || last === undefined) return { _tag: "Refused", reason: "empty" };
  const contentStart =
    first.inline.kind === "text" && first.inline.to - first.inline.from === first.inline.text.length
      ? first.inline.from + (from - first.start)
      : first.inline.from;
  const contentEnd =
    last.inline.kind === "text" && last.inline.to - last.inline.from === last.inline.text.length
      ? last.inline.from + (to - last.start)
      : last.inline.to;
  const edited = insertAt(
    insertAt(markdown, rawAt(unit, contentEnd), "=="),
    rawAt(unit, contentStart),
    "==",
  );
  const before = unit.inlines.filter(
    (inline) => inline.kind === "highlight" && inline.from < contentStart,
  ).length;
  return { _tag: "Edited", markdown: edited, passage: `${n}.${before + 1}` };
};

const locate = (article: Article, id: string) => {
  const [n, k] = id.split(".").map(Number);
  const unit = n === undefined ? undefined : article.units[n - 1];
  if (unit === undefined || k === undefined) return null;
  let count = 0;
  for (const [at, inline] of unit.inlines.entries()) {
    if (inline.kind !== "highlight") continue;
    count++;
    if (count !== k) continue;
    const next = unit.inlines[at + 1];
    const note = next?.kind === "note" && next.label.startsWith(GLOSE_NOTE) ? next : null;
    return { unit, inline, note };
  }
  return null;
};

const footnoteSpan = (markdown: string, label: string) => {
  const pattern = new RegExp(
    `(^|\\n)\\[\\^${label.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&")}\\]:[^\\n]*(\\n(?:( {4}|\\t)[^\\n]*|[ \\t]*(?=\\n( {4}|\\t))))*`,
    "u",
  );
  const match = pattern.exec(markdown);
  if (match === null) return null;
  const start = match.index + (match[1]?.length ?? 0);
  return { start, end: match.index + match[0].length };
};

const renderFootnote = (label: string, words: string) =>
  `[^${label}]: ${words
    .trim()
    .split(/\r?\n/u)
    .map((line, at) => (at === 0 || line.trim() === "" ? line.trim() : `    ${line.trim()}`))
    .join("\n")
    .replaceAll("\n\n", "\n    \n")}`;

export const removePassage = (markdown: string, id: string): PassageEdit => {
  const found = locate(parseArticle(markdown), id);
  if (found === null) return { _tag: "Refused", reason: "not-found" };
  const { unit, inline, note } = found;
  let edited = markdown;
  if (note !== null) {
    const span = footnoteSpan(edited, note.label);
    if (span !== null) {
      edited = (edited.slice(0, span.start) + edited.slice(span.end)).replace(/\n{3,}$/u, "\n\n");
    }
    edited = removeAt(edited, rawAt(unit, note.from), note.to - note.from);
  }
  edited = removeAt(edited, rawAt(unit, inline.to - 2), 2);
  edited = removeAt(edited, rawAt(unit, inline.from), 2);
  return { _tag: "Edited", markdown: `${edited.trimEnd()}\n`, passage: null };
};

export const setPassageWords = (markdown: string, id: string, words: string): PassageEdit => {
  const article = parseArticle(markdown);
  const found = locate(article, id);
  if (found === null) return { _tag: "Refused", reason: "not-found" };
  const { unit, inline, note } = found;
  const text = words.trim();
  if (note !== null) {
    const span = footnoteSpan(markdown, note.label);
    if (text === "") {
      let edited = markdown;
      if (span !== null) edited = edited.slice(0, span.start) + edited.slice(span.end);
      edited = removeAt(edited, rawAt(unit, note.from), note.to - note.from);
      return { _tag: "Edited", markdown: `${edited.trimEnd()}\n`, passage: id };
    }
    if (span !== null) {
      return {
        _tag: "Edited",
        markdown:
          markdown.slice(0, span.start) +
          renderFootnote(note.label, text) +
          markdown.slice(span.end),
        passage: id,
      };
    }
    return {
      _tag: "Edited",
      markdown: `${markdown.trimEnd()}\n\n${renderFootnote(note.label, text)}\n`,
      passage: id,
    };
  }
  if (text === "") return { _tag: "Edited", markdown, passage: id };
  const label = nextGloseLabel(article.footnotes);
  const withRef = insertAt(markdown, rawAt(unit, inline.to), `[^${label}]`);
  return {
    _tag: "Edited",
    markdown: `${withRef.trimEnd()}\n\n${renderFootnote(label, text)}\n`,
    passage: id,
  };
};

const QUOTE_EDGES = `"'“”‘’«»„…`;

export const findInArticle = (
  article: Pick<Article, "units">,
  quote: string,
): { readonly n: number; readonly text: string } | null => {
  const words = trimWhere(quote, (char) => QUOTE_EDGES.includes(char) || isSpace(char))
    .split(/\s+/u)
    .filter((word) => word !== "");
  if (words.length === 0) return null;
  const pattern = new RegExp(
    words.map((word) => word.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("\\s+"),
    "iu",
  );
  for (const unit of article.units) {
    const match = pattern.exec(unit.plain);
    if (match !== null) return { n: unit.n, text: match[0] };
  }
  return null;
};

export const articleForAi = (article: Article): string =>
  article.blocks
    .flatMap((block): string[] => {
      switch (block.kind) {
        case "heading":
          return [`${"#".repeat(block.level)} ${block.text}`];
        case "paragraph":
          return [`¶ ${block.unit.n}: ${block.unit.plain}`];
        case "list":
          return block.items.map(
            (item) => `¶ ${item.unit.n}: ${"  ".repeat(item.depth)}- ${item.unit.plain}`,
          );
        case "quote":
          return block.units.map((unit) => `¶ ${unit.n}: > ${unit.plain}`);
        case "code":
          return ["```" + block.lang, block.text, "```"];
        case "table":
          return [
            [block.head, ...block.rows]
              .map((row) => `| ${row.map((cell) => plainOf(cell)).join(" | ")} |`)
              .join("\n"),
          ];
        case "image":
          return [`[image: ${block.alt}]`];
        case "rule":
          return ["---"];
        default:
          return absurd(block);
      }
    })
    .join("\n\n");
