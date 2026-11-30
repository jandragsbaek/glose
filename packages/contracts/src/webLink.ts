import { MARKDOWN_CODE } from "./graph.ts";
import { findReferences } from "./writing.ts";

export interface WebLinkToken {
  readonly start: number;
  readonly end: number;
  readonly textStart: number;
  readonly textEnd: number;
  readonly address: string;
}

const AUTOLINK = /^<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/u;

const TITLE = /^[ \t]*(?:\n[ \t]*)?(?:"[^"]*"|'[^']*'|\([^()]*\))/u;

const closingBracket = (body: string, open: number) => {
  let depth = 0;
  for (let at = open; at < body.length; at++) {
    const char = body[at];
    if (char === "\\") {
      at += 1;
      continue;
    }
    if (char === "\n" && body[at + 1] === "\n") return -1;
    if (char === "[") depth += 1;
    else if (char === "]") {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  return -1;
};

const bareDestinationEnd = (body: string, from: number) => {
  let depth = 0;
  let at = from;
  for (; at < body.length; at++) {
    const char = body[at] ?? "";
    if (char === "\\") {
      at += 1;
      continue;
    }
    if (/\s/u.test(char) || (char === ")" && depth === 0)) break;
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
  }
  return depth === 0 ? at : -1;
};

const destination = (
  body: string,
  open: number,
): { readonly address: string; readonly end: number } | null => {
  let at = open + 1;
  while (body[at] === " " || body[at] === "\t") at += 1;
  let address: string;
  if (body[at] === "<") {
    const close = body.indexOf(">", at);
    if (close < 0 || /[\n<]/u.test(body.slice(at + 1, close))) return null;
    address = body.slice(at + 1, close);
    at = close + 1;
  } else {
    const end = bareDestinationEnd(body, at);
    if (end < 0) return null;
    address = body.slice(at, end);
    at = end;
  }
  const title = TITLE.exec(body.slice(at));
  if (title !== null && /\s/u.test(body[at] ?? "")) at += title[0].length;
  while (body[at] === " " || body[at] === "\t" || body[at] === "\n") at += 1;
  return body[at] === ")" ? { address, end: at + 1 } : null;
};

export const findWebLinks = (body: string): ReadonlyArray<WebLinkToken> => {
  let text = body;
  const hide = (from: number, to: number) => {
    text = text.slice(0, from) + " ".repeat(to - from) + text.slice(to);
  };
  for (const match of body.matchAll(MARKDOWN_CODE)) {
    hide(match.index, match.index + match[0].length);
  }
  for (const token of findReferences(body)) hide(token.start, token.end);
  const out: Array<WebLinkToken> = [];
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === "\\") {
      at += 1;
      continue;
    }
    if (char === "<") {
      const auto = AUTOLINK.exec(text.slice(at));
      if (auto !== null) {
        const end = at + auto[0].length;
        out.push({ start: at, end, textStart: at + 1, textEnd: end - 1, address: auto[1] ?? "" });
        at = end - 1;
      }
      continue;
    }
    if (char !== "[" || text[at - 1] === "!") continue;
    const close = closingBracket(text, at);
    if (close < 0 || text[close + 1] !== "(") continue;
    const target = destination(text, close + 1);
    if (target === null) continue;
    out.push({
      start: at,
      end: target.end,
      textStart: at + 1,
      textEnd: close,
      address: target.address,
    });
    at = target.end - 1;
  }
  return out;
};

export const webLinkAt = (body: string, pos: number): WebLinkToken | null =>
  findWebLinks(body).find((link) => link.start <= pos && pos <= link.end) ?? null;

export const outsideWebLink = (body: string, from: number, to: number) => {
  const link = webLinkAt(body, from);
  return link !== null && link.start < from && from < link.end
    ? { from: link.end, to: link.end }
    : { from, to };
};

export const webLinkCount = (body: string): number =>
  findWebLinks(body).filter((link) => /^https?:\/\//iu.test(link.address)).length;

export const opensAsLink = (address: string): boolean =>
  /^(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/[^\s]|[Mm][Aa][Ii][Ll][Tt][Oo]:)/u.test(address);

const schemed = (trimmed: string): string | null => {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/u.test(trimmed)) return trimmed;
  return /^[^\s/]+\.[^\s/]{2,}/u.test(trimmed) ? `https://${trimmed.replace(/^\/+/u, "")}` : null;
};

const percentParen = (char: string) => (char === "(" ? "%28" : "%29");

export const webAddress = (typed: string): string | null => {
  const trimmed = typed.trim();
  if (trimmed === "") return null;
  const withScheme = schemed(trimmed);
  if (withScheme === null || !/^[Hh][Tt][Tt][Pp][Ss]?:\/\/[^\s/]+/u.test(withScheme)) return null;
  let depth = 0;
  let paired = true;
  for (const char of withScheme) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (depth < 0) paired = false;
  }
  if (depth !== 0) paired = false;
  return withScheme
    .replaceAll(/\s/gu, "%20")
    .replaceAll(/[<>]/gu, (char) => (char === "<" ? "%3C" : "%3E"))
    .replaceAll(/[()]/gu, (char) => (paired ? char : percentParen(char)));
};

export const webLinkWords = (body: string, blank = " "): string => {
  let out = body;
  for (const link of findWebLinks(body)) {
    const before = blank.repeat(link.textStart - link.start);
    const after = blank.repeat(link.end - link.textEnd);
    out =
      out.slice(0, link.start) +
      before +
      out.slice(link.textStart, link.textEnd) +
      after +
      out.slice(link.end);
  }
  return out;
};
