import {
  type Article,
  type ArticleBlock,
  type ArticlePassage,
  type ArticleSection,
  type ArticleUnit,
  FRONTMATTER,
  GLOSE_NOTE,
  type Inline,
  type ListItem,
  parseInlines,
  plainOf,
} from "./articleInline.ts";

interface Line {
  readonly text: string;
  readonly start: number;
}

const linesOf = (markdown: string, offset: number): Line[] => {
  const out: Line[] = [];
  let start = offset;
  for (const text of markdown.slice(offset).split("\n")) {
    out.push({ text: text.replace(/\r$/u, ""), start });
    start += text.length + 1;
  }
  return out;
};

const blank = (line: Line | undefined) => line === undefined || line.text.trim() === "";

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)/u;
const HEADING_START = /^ {0,3}(#{1,6})(?![^ \t])/u;
const LINE_BREAK = /[\r\u2028\u2029]/u;
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])[ \t]+/u;
const QUOTE = /^ {0,3}> ?/u;
const FOOTNOTE = /^\[\^([^\]\s]+)\]:[ \t]?/u;
const TABLE_SEPARATOR = /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$/u;
const isTableSeparator = (text: string) =>
  // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- linear on the trimmed line: each repeat starts with a "|".
  // nosemgrep: detect-redos
  TABLE_SEPARATOR.test(text.trim());

const isSpaceOrTab = (char: string | undefined) => char === " " || char === "\t";

const headingOf = (text: string): { readonly level: number; readonly content: string } | null => {
  const start = HEADING_START.exec(text);
  if (start === null || LINE_BREAK.test(text)) return null;
  let from = start[0].length;
  let to = text.length;
  while (from < to && isSpaceOrTab(text[from])) from += 1;
  while (to > from && isSpaceOrTab(text[to - 1])) to -= 1;
  let closing = to;
  while (closing > from && text[closing - 1] === "#") closing -= 1;
  if (closing < to && closing > from && isSpaceOrTab(text[closing - 1])) {
    to = closing;
    while (to > from && isSpaceOrTab(text[to - 1])) to -= 1;
  }
  return { level: (start[1] ?? "").length, content: text.slice(from, to) };
};
const IMAGE_LINE = /^\s*!\[[^\]]*\]\([^)]*\)\s*$/u;

const startsBlock = (line: Line, next: Line | undefined) =>
  FENCE.test(line.text) ||
  headingOf(line.text) !== null ||
  // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- linear: each repeat starts with its own "*", "-" or "_".
  // nosemgrep: detect-redos
  RULE.test(line.text) ||
  LIST.test(line.text) ||
  QUOTE.test(line.text) ||
  FOOTNOTE.test(line.text) ||
  (line.text.includes("|") && next !== undefined && isTableSeparator(next.text));

const unitContent = (parts: ReadonlyArray<Line>) => {
  let content = "";
  const rawOf: number[] = [];
  parts.forEach((part, index) => {
    const previous = parts[index - 1];
    if (previous !== undefined) {
      rawOf.push(previous.start + previous.text.length);
      content += "\n";
    }
    for (let at = 0; at < part.text.length; at++) rawOf.push(part.start + at);
    content += part.text;
  });
  const last = parts.at(-1);
  rawOf.push(last === undefined ? 0 : last.start + last.text.length);
  return { content, rawOf };
};

const trimParts = (parts: ReadonlyArray<Line>) =>
  parts.map((part) => {
    const lead = part.text.length - part.text.trimStart().length;
    const text = part.text.slice(lead).trimEnd();
    return { text, start: part.start + lead };
  });

const tableCells = (line: Line) => {
  const text = line.text.trim().replace(/^\|/u, "").replace(/\|$/u, "");
  return text.split(/(?<!\\)\|/u).map((cell) => parseInlines(cell.trim()));
};

const slugText = (inlines: ReadonlyArray<Inline>) =>
  plainOf(inlines).replaceAll(/\s+/gu, " ").trim();

interface Heading {
  readonly title: string;
  readonly level: number;
  readonly firstUnit: number;
}

interface Parser {
  readonly lines: ReadonlyArray<Line>;
  index: number;
  readonly blocks: ArticleBlock[];
  readonly units: ArticleUnit[];
  readonly footnotes: Map<string, string>;
  readonly headings: Heading[];
}

type BlockParser = (parser: Parser, line: Line) => boolean;

const peek = (parser: Parser, ahead = 0): Line | undefined => parser.lines[parser.index + ahead];

const takeWhile = (parser: Parser, keep: (line: Line, next: Line | undefined) => boolean) => {
  const taken: Line[] = [];
  for (
    let line = peek(parser);
    line !== undefined && keep(line, peek(parser, 1));
    line = peek(parser)
  ) {
    taken.push(line);
    parser.index++;
  }
  return taken;
};

const makeUnit = (parser: Parser, parts: ReadonlyArray<Line>): ArticleUnit => {
  const { content, rawOf } = unitContent(trimParts(parts));
  const inlines = parseInlines(content);
  const unit: ArticleUnit = {
    n: parser.units.length + 1,
    content,
    rawOf,
    inlines,
    plain: plainOf(inlines),
  };
  parser.units.push(unit);
  return unit;
};

const skipBlank: BlockParser = (parser, line) => {
  if (!blank(line)) return false;
  parser.index++;
  return true;
};

const parseFence: BlockParser = (parser, line) => {
  const fence = FENCE.exec(line.text);
  if (fence === null) return false;
  const [, marker = "", lang = ""] = fence;
  parser.index++;
  const body = takeWhile(parser, (next) => !next.text.trimStart().startsWith(marker));
  parser.index++;
  parser.blocks.push({ kind: "code", lang, text: body.map((next) => next.text).join("\n") });
  return true;
};

const parseHeading: BlockParser = (parser, line) => {
  const heading = headingOf(line.text);
  if (heading === null) return false;
  const { level, content } = heading;
  const inlines = parseInlines(content);
  const text = slugText(inlines);
  parser.headings.push({ title: text, level, firstUnit: parser.units.length + 1 });
  parser.blocks.push({
    kind: "heading",
    level,
    inlines,
    text,
    section: parser.headings.length - 1,
  });
  parser.index++;
  return true;
};

const parseRule: BlockParser = (parser, line) => {
  // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- linear: each repeat starts with its own "*", "-" or "_".
  // nosemgrep: detect-redos
  if (!RULE.test(line.text)) return false;
  parser.blocks.push({ kind: "rule" });
  parser.index++;
  return true;
};

const INDENTED = /^( {4}|\t)/u;

const footnoteLine = (line: Line | undefined, next: Line | undefined): string | null => {
  if (line === undefined) return null;
  if (INDENTED.test(line.text)) return line.text.replace(INDENTED, "");
  if (blank(line) && INDENTED.test(next?.text ?? "")) return "";
  return null;
};

const parseFootnote: BlockParser = (parser, line) => {
  const footnote = FOOTNOTE.exec(line.text);
  if (footnote === null) return false;
  const [marker, label = ""] = footnote;
  const body = [line.text.slice(marker.length)];
  parser.index++;
  for (
    let next = footnoteLine(peek(parser), peek(parser, 1));
    next !== null;
    next = footnoteLine(peek(parser), peek(parser, 1))
  ) {
    body.push(next);
    parser.index++;
  }
  parser.footnotes.set(label, body.join("\n").trim());
  return true;
};

const parseTable: BlockParser = (parser, line) => {
  if (!line.text.includes("|") || !isTableSeparator(peek(parser, 1)?.text ?? "")) return false;
  parser.index += 2;
  const rows = takeWhile(parser, (next) => !blank(next) && next.text.includes("|"));
  parser.blocks.push({ kind: "table", head: tableCells(line), rows: rows.map(tableCells) });
  return true;
};

const parseImage: BlockParser = (parser, line) => {
  if (!IMAGE_LINE.test(line.text)) return false;
  const image = parseInlines(line.text.trim()).find((inline) => inline.kind === "image");
  if (image?.kind === "image") {
    parser.blocks.push({ kind: "image", alt: image.alt, src: image.src });
  }
  parser.index++;
  return true;
};

const unquote = (line: Line): Line => {
  const prefix = QUOTE.exec(line.text)?.[0].length ?? 0;
  return { text: line.text.slice(prefix), start: line.start + prefix };
};

const paragraphRuns = (lines: ReadonlyArray<Line>) => {
  const runs: Line[][] = [];
  let run: Line[] = [];
  for (const part of [...lines, { text: "", start: 0 }]) {
    if (part.text.trim() !== "") {
      run.push(part);
      continue;
    }
    if (run.length > 0) runs.push(run);
    run = [];
  }
  return runs;
};

const parseQuote: BlockParser = (parser, line) => {
  if (!QUOTE.test(line.text)) return false;
  const quoted = takeWhile(parser, (next) => QUOTE.test(next.text)).map(unquote);
  const units = paragraphRuns(quoted).map((run) => makeUnit(parser, run));
  parser.blocks.push({ kind: "quote", units });
  return true;
};

const depthOf = (indents: number[], indent: number) => {
  let top = indents.at(-1);
  while (top !== undefined && top > indent) {
    indents.pop();
    top = indents.at(-1);
  }
  if (top === undefined || top < indent) indents.push(indent);
  return indents.length - 1;
};

const continuesItem = (line: Line, next: Line | undefined) =>
  !blank(line) && !LIST.test(line.text) && !startsBlock(line, next);

const parseListItem = (parser: Parser, indents: number[]): ListItem | null => {
  const line = peek(parser);
  if (line === undefined) return null;
  const item = LIST.exec(line.text);
  if (item === null) return null;
  const [marker, lead = ""] = item;
  const depth = depthOf(indents, lead.length);
  parser.index++;
  const first = { text: line.text.slice(marker.length), start: line.start + marker.length };
  const unit = makeUnit(parser, [first, ...takeWhile(parser, continuesItem)]);
  if (blank(peek(parser)) && LIST.test(peek(parser, 1)?.text ?? "")) parser.index++;
  return { depth, unit };
};

const parseList: BlockParser = (parser, line) => {
  const list = LIST.exec(line.text);
  if (list === null) return false;
  const ordered = /\d/u.test(list[2] ?? "");
  const items: ListItem[] = [];
  const indents: number[] = [];
  for (
    let item = parseListItem(parser, indents);
    item !== null;
    item = parseListItem(parser, indents)
  ) {
    items.push(item);
  }
  parser.blocks.push({ kind: "list", ordered, items });
  return true;
};

const parseParagraph: BlockParser = (parser, line) => {
  parser.index++;
  const rest = takeWhile(parser, (next, after) => !blank(next) && !startsBlock(next, after));
  parser.blocks.push({ kind: "paragraph", unit: makeUnit(parser, [line, ...rest]) });
  return true;
};

const BLOCK_PARSERS: ReadonlyArray<BlockParser> = [
  skipBlank,
  parseFence,
  parseHeading,
  parseRule,
  parseFootnote,
  parseTable,
  parseImage,
  parseQuote,
  parseList,
  parseParagraph,
];

const parseBlocks = (parser: Parser) => {
  for (let line = peek(parser); line !== undefined; line = peek(parser)) {
    const current = line;
    BLOCK_PARSERS.some((parse) => parse(parser, current));
  }
};

const unitPassages = (unit: ArticleUnit, footnotes: ReadonlyMap<string, string>) => {
  const passages: ArticlePassage[] = [];
  let plainAt = 0;
  unit.inlines.forEach((inline, at) => {
    const start = plainAt;
    plainAt += plainOf([inline]).length;
    if (inline.kind !== "highlight") return;
    const next = unit.inlines[at + 1];
    const label = next?.kind === "note" && next.label.startsWith(GLOSE_NOTE) ? next.label : null;
    passages.push({
      id: `${unit.n}.${passages.length + 1}`,
      n: unit.n,
      at: start,
      text: plainOf(inline.children).replaceAll(/\s+/gu, " ").trim(),
      words: label === null ? null : (footnotes.get(label) ?? null),
    });
  });
  return passages;
};

const sectionsOf = (headings: ReadonlyArray<Heading>, unitCount: number): ArticleSection[] =>
  headings.map((heading, at) => {
    const nextFirst = headings[at + 1]?.firstUnit ?? unitCount + 1;
    const last = nextFirst - 1;
    return {
      title: heading.title,
      level: heading.level,
      first: heading.firstUnit <= last ? heading.firstUnit : null,
      last: heading.firstUnit <= last ? last : null,
    };
  });

const wordCount = (units: ReadonlyArray<ArticleUnit>) =>
  units.reduce(
    (sum, unit) =>
      sum + unit.plain.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length,
    0,
  );

export const parseArticle = (markdown: string): Article => {
  const frontmatter = FRONTMATTER.exec(markdown);
  const parser: Parser = {
    lines: linesOf(markdown, frontmatter === null ? 0 : frontmatter[0].length),
    index: 0,
    blocks: [],
    units: [],
    footnotes: new Map(),
    headings: [],
  };
  parseBlocks(parser);
  const { blocks, units, footnotes, headings } = parser;
  const passages = units.flatMap((unit) => unitPassages(unit, footnotes));
  const sections = sectionsOf(headings, units.length);
  return { blocks, units, passages, sections, footnotes, words: wordCount(units) };
};
