import { type Language, type Reading, type ReadingList, ReadingPlace } from "@glose/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Yaml from "yaml";

import { FRONTMATTER, parseYaml } from "./sourceFile.ts";

const Text = Schema.Union([Schema.String, Schema.Number]);

const SavedReading = Schema.Struct({
  source: Text,
  place: Schema.optionalKey(ReadingPlace),
  minutes: Schema.optionalKey(Schema.Number),
});
const decodeReading = Schema.decodeUnknownOption(SavedReading);

const ReadingListFrontmatter = Schema.Struct({
  glose: Schema.Literal("reading-list"),
  question: Text,
  known: Schema.optionalKey(Schema.NullOr(Text)),
  reading: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Unknown))),
  from: Schema.optionalKey(Schema.NullOr(Text)),
});
const decodeFrontmatter = Schema.decodeUnknownOption(ReadingListFrontmatter);

export const READING_LIST_FIELDS: ReadonlySet<string> = new Set(
  Object.keys(ReadingListFrontmatter.fields),
);

export type ReadingListContent = Omit<ReadingList, "id" | "modified">;

const linkTarget = (text: string): string =>
  text
    .trim()
    .replace(/^\[\[(.*)\]\]$/u, "$1")
    .replace(/[|#].*$/u, "")
    .trim();

const readingsOf = (items: ReadonlyArray<unknown>): ReadonlyArray<Reading> => {
  const seen = new Set<string>();
  return items.flatMap((item) =>
    Option.toArray(
      decodeReading(item).pipe(
        Option.map((saved) => ({
          source: String(saved.source)
            .trim()
            .replace(/^\[\[(.*)\]\]$/u, "$1")
            .trim(),
          place: saved.place ?? "core",
          minutes: Math.max(1, Math.round(saved.minutes ?? 1)),
        })),
        Option.filter((reading) => {
          const key = reading.source.toLocaleLowerCase("und");
          if (reading.source === "" || seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
      ),
    ),
  );
};

export const parseReadingListFile = (markdown: string): Option.Option<ReadingListContent> => {
  const match = FRONTMATTER.exec(markdown.replaceAll(/\r\n?/gu, "\n"));
  if (match === null) return Option.none();
  return decodeFrontmatter(parseYaml(match[1] ?? "")).pipe(
    Option.filter((data) => String(data.question).trim() !== ""),
    Option.map((data) => ({
      question: String(data.question).trim(),
      known: data.known === undefined || data.known === null ? "" : String(data.known).trim(),
      readings: readingsOf(data.reading ?? []),
      from:
        data.from === undefined || data.from === null || linkTarget(String(data.from)) === ""
          ? null
          : linkTarget(String(data.from)),
    })),
  );
};

const KNOWN: Record<Language, string> = {
  en: "What I already know",
  da: "Det ved jeg allerede",
};

export const bodyOf = (markdown: string): string =>
  FRONTMATTER.exec(markdown.replaceAll(/\r\n?/gu, "\n"))?.[2] ?? "";

export const firstBody = (
  content: Pick<ReadingListContent, "question" | "known">,
  language: Language,
): string =>
  `\n${[`# ${content.question}`, ...(content.known === "" ? [] : [`${KNOWN[language]}: ${content.known}`])].join("\n\n")}\n`;

export const renderReadingListFile = (content: ReadingListContent, body: string): string => {
  const frontmatter = {
    glose: "reading-list",
    question: content.question,
    ...(content.known === "" ? {} : { known: content.known }),
    ...(content.from === null ? {} : { from: `[[${content.from}]]` }),
    reading: content.readings.map(({ source, place, minutes }) => ({
      source: `[[${source}]]`,
      place,
      minutes,
    })),
  };
  return `---\n${Yaml.stringify(frontmatter)}---\n${body}`;
};
