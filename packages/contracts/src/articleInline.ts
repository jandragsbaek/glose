import { absurd } from "effect";

export type Inline =
  | { readonly kind: "text"; readonly text: string; readonly from: number; readonly to: number }
  | { readonly kind: "code"; readonly text: string; readonly from: number; readonly to: number }
  | {
      readonly kind: "strong" | "em" | "highlight";
      readonly children: ReadonlyArray<Inline>;
      readonly from: number;
      readonly to: number;
    }
  | {
      readonly kind: "link";
      readonly href: string;
      readonly children: ReadonlyArray<Inline>;
      readonly from: number;
      readonly to: number;
    }
  | {
      readonly kind: "image";
      readonly alt: string;
      readonly src: string;
      readonly from: number;
      readonly to: number;
    }
  | { readonly kind: "note"; readonly label: string; readonly from: number; readonly to: number };

export interface ArticleUnit {
  readonly n: number;
  readonly content: string;
  readonly rawOf: ReadonlyArray<number>;
  readonly inlines: ReadonlyArray<Inline>;
  readonly plain: string;
}

export interface ListItem {
  readonly depth: number;
  readonly unit: ArticleUnit;
}

export type ArticleBlock =
  | {
      readonly kind: "heading";
      readonly level: number;
      readonly inlines: ReadonlyArray<Inline>;
      readonly text: string;
      readonly section: number;
    }
  | { readonly kind: "paragraph"; readonly unit: ArticleUnit }
  | { readonly kind: "list"; readonly ordered: boolean; readonly items: ReadonlyArray<ListItem> }
  | { readonly kind: "quote"; readonly units: ReadonlyArray<ArticleUnit> }
  | { readonly kind: "code"; readonly lang: string; readonly text: string }
  | {
      readonly kind: "table";
      readonly head: ReadonlyArray<ReadonlyArray<Inline>>;
      readonly rows: ReadonlyArray<ReadonlyArray<ReadonlyArray<Inline>>>;
    }
  | { readonly kind: "image"; readonly alt: string; readonly src: string }
  | { readonly kind: "rule" };

export interface ArticlePassage {
  readonly id: string;
  readonly n: number;
  readonly at: number;
  readonly text: string;
  readonly words: string | null;
}

export interface ArticleSection {
  readonly title: string;
  readonly level: number;
  readonly first: number | null;
  readonly last: number | null;
}

export interface Article {
  readonly blocks: ReadonlyArray<ArticleBlock>;
  readonly units: ReadonlyArray<ArticleUnit>;
  readonly passages: ReadonlyArray<ArticlePassage>;
  readonly sections: ReadonlyArray<ArticleSection>;
  readonly footnotes: ReadonlyMap<string, string>;
  readonly words: number;
}

export const GLOSE_NOTE = "glose-";

export const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/u;

export const articleFrontmatter = (markdown: string): string | null => {
  const match = FRONTMATTER.exec(markdown);
  return match === null
    ? null
    : match[0].replace(/^---\r?\n/u, "").replace(/\r?\n---[ \t]*\r?\n?$/u, "");
};

export const articleBody = (markdown: string): string =>
  markdown.replace(FRONTMATTER, "").replace(/^\s+/u, "");

const escapable = /[\\`*_{}[\]()#+\-.!|=~<>]/u;

interface Span {
  readonly content: string;
  readonly end: number;
}

const RULE_START = new Set(["\\", "`", "!", "[", "<", "=", "*", "_"]);

type Found = { readonly inline: Inline } | { readonly skipTo: number } | null;

type InlineRule = (span: Span, at: number) => Found;

const findClosing = ({ content, end }: Span, marker: string, from: number): number => {
  let at = from;
  while (at < end) {
    const found = content.indexOf(marker, at);
    if (found === -1 || found + marker.length > end) return -1;
    if (content[found - 1] !== "\\" && found > from) return found;
    at = found + 1;
  }
  return -1;
};

const matchBracket = ({ content, end }: Span, open: number): number => {
  let depth = 0;
  for (let at = open; at < end; at++) {
    const char = content[at];
    if (char === "\\") {
      at++;
      continue;
    }
    if (char === "[") depth++;
    if (char === "]") depth--;
    if (char === "]" && depth === 0) return at;
  }
  return -1;
};

const wordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

const spaceAt = (content: string, at: number) => /\s/u.test(content[at] ?? " ");

const IMAGE_TARGET = /^\(([^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)/u;
const LINK_TARGET = /^\(<?([^()\s>]*(?:\([^()]*\)[^()\s>]*)*)>?(?:\s+"[^"]*")?\)/u;

const bracketTarget = (span: Span, open: number, pattern: RegExp) => {
  const close = matchBracket(span, open);
  if (close === -1) return null;
  const target = pattern.exec(span.content.slice(close + 1, span.end));
  if (target === null) return null;
  return { close, to: close + 1 + target[0].length, href: target[1] ?? "" };
};

const escaped: InlineRule = ({ content }, at) => {
  const next = content.charAt(at + 1);
  if (content.charAt(at) !== "\\" || !escapable.test(next)) return null;
  return { inline: { kind: "text", text: next, from: at, to: at + 2 } };
};

const codeSpan: InlineRule = ({ content, end }, at) => {
  if (content.charAt(at) !== "`") return null;
  const run = /^`+/u.exec(content.slice(at, end))?.[0] ?? "`";
  const close = content.indexOf(run, at + run.length);
  if (close === -1 || close + run.length > end) return { skipTo: at + run.length };
  const text = content.slice(at + run.length, close).trim();
  return { inline: { kind: "code", text, from: at, to: close + run.length } };
};

const image: InlineRule = (span, at) => {
  if (!span.content.startsWith("![", at)) return null;
  const target = bracketTarget(span, at + 1, IMAGE_TARGET);
  if (target === null) return null;
  const alt = span.content.slice(at + 2, target.close);
  return { inline: { kind: "image", alt, src: target.href, from: at, to: target.to } };
};

const footnoteRef: InlineRule = ({ content, end }, at) => {
  if (!content.startsWith("[^", at)) return null;
  const close = content.indexOf("]", at);
  if (close === -1 || close >= end) return null;
  const label = content.slice(at + 2, close);
  if (!/^[^\s\]]+$/u.test(label)) return null;
  return { inline: { kind: "note", label, from: at, to: close + 1 } };
};

const link: InlineRule = (span, at) => {
  if (span.content.charAt(at) !== "[") return null;
  const target = bracketTarget(span, at, LINK_TARGET);
  if (target === null) return null;
  const children = inlinesIn({ content: span.content, end: target.close }, at + 1);
  return { inline: { kind: "link", href: target.href, children, from: at, to: target.to } };
};

const autolink: InlineRule = ({ content, end }, at) => {
  if (content.charAt(at) !== "<") return null;
  const auto = /^<(https?:\/\/[^\s>]+)>/u.exec(content.slice(at, end));
  if (auto === null) return null;
  const [whole, href = ""] = auto;
  const to = at + whole.length;
  const children: Inline[] = [{ kind: "text", text: href, from: at + 1, to: to - 1 }];
  return { inline: { kind: "link", href, children, from: at, to } };
};

const strongOrHighlight: InlineRule = (span, at) => {
  const { content } = span;
  const pair = content.slice(at, at + 2);
  if (pair !== "==" && pair !== "**" && pair !== "__") return null;
  const close = findClosing(span, pair, at + 2);
  const leftOk = pair !== "__" || !wordChar(content[at - 1]);
  if (close === -1 || spaceAt(content, at + 2) || !leftOk || spaceAt(content, close - 1)) {
    return { skipTo: at + 2 };
  }
  const kind = pair === "==" ? "highlight" : "strong";
  const children = inlinesIn({ content, end: close }, at + 2);
  return { inline: { kind, children, from: at, to: close + 2 } };
};

const emphasis: InlineRule = (span, at) => {
  const { content } = span;
  const char = content.charAt(at);
  if (char !== "*" && char !== "_") return null;
  const close = findClosing(span, char, at + 1);
  if (close === -1 || spaceAt(content, at + 1) || spaceAt(content, close - 1)) return null;
  if (char === "_" && (wordChar(content[at - 1]) || wordChar(content[close + 1]))) return null;
  const children = inlinesIn({ content, end: close }, at + 1);
  return { inline: { kind: "em", children, from: at, to: close + 1 } };
};

const INLINE_RULES: ReadonlyArray<InlineRule> = [
  escaped,
  codeSpan,
  image,
  footnoteRef,
  link,
  autolink,
  strongOrHighlight,
  emphasis,
];

const inlinesIn = (span: Span, from: number): Inline[] => {
  const { content, end } = span;
  const out: Inline[] = [];
  let text = from;
  let at = from;
  while (at < end) {
    let found: Found = null;
    const rules = RULE_START.has(content.charAt(at)) ? INLINE_RULES : [];
    for (let rule = 0; found === null && rule < rules.length; rule++) {
      found = rules[rule]?.(span, at) ?? null;
    }
    if (found === null) {
      at++;
      continue;
    }
    if ("skipTo" in found) {
      at = found.skipTo;
      continue;
    }
    if (at > text) out.push({ kind: "text", text: content.slice(text, at), from: text, to: at });
    out.push(found.inline);
    at = found.inline.to;
    text = at;
  }
  if (end > text) out.push({ kind: "text", text: content.slice(text, end), from: text, to: end });
  return out;
};

export const parseInlines = (content: string, from = 0, end = content.length): Inline[] =>
  inlinesIn({ content, end }, from);

export const plainOf = (inlines: ReadonlyArray<Inline>): string => {
  let plain = "";
  for (const inline of inlines) {
    switch (inline.kind) {
      case "text":
      case "code":
        plain += inline.text;
        break;
      case "image":
      case "note":
        break;
      case "strong":
      case "em":
      case "highlight":
      case "link":
        plain += plainOf(inline.children);
        break;
      default:
        absurd(inline);
    }
  }
  return plain;
};
