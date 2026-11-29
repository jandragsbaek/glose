import {
  inRouteOrder,
  type Language,
  type Reading,
  type ReadingList,
  ReadingPlace,
  READING_PLACES,
} from "@glose/contracts";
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
});
const decodeFrontmatter = Schema.decodeUnknownOption(ReadingListFrontmatter);

export const READING_LIST_FIELDS: ReadonlySet<string> = new Set(
  Object.keys(ReadingListFrontmatter.fields),
);

export type ReadingListContent = Omit<ReadingList, "id" | "modified">;

const readingsOf = (items: ReadonlyArray<unknown>): ReadonlyArray<Reading> => {
  const seen = new Set<string>();
  return items.flatMap((item) =>
    Option.toArray(
      decodeReading(item).pipe(
        Option.map((saved) => ({
          source: String(saved.source).trim(),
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
  const match = FRONTMATTER.exec(markdown.replace(/\r\n?/g, "\n"));
  if (!match) return Option.none();
  return decodeFrontmatter(parseYaml(match[1] ?? "")).pipe(
    Option.filter((data) => String(data.question).trim() !== ""),
    Option.map((data) => ({
      question: String(data.question).trim(),
      known: data.known === undefined || data.known === null ? "" : String(data.known).trim(),
      readings: readingsOf(data.reading ?? []),
    })),
  );
};

const HEADINGS: Record<Language, Record<ReadingList["readings"][number]["place"], string>> = {
  en: { start: "Start here", core: "Then", deeper: "Deeper" },
  da: { start: "Start her", core: "Derefter", deeper: "Dybere" },
};

const KNOWN: Record<Language, string> = {
  en: "What I already know",
  da: "Det ved jeg allerede",
};

const MINUTES: Record<Language, (minutes: number) => string> = {
  en: (minutes) => `${minutes} min`,
  da: (minutes) => `${minutes} min.`,
};

export const renderReadingListFile = (content: ReadingListContent, language: Language): string => {
  const frontmatter = {
    glose: "reading-list",
    question: content.question,
    ...(content.known === "" ? {} : { known: content.known }),
    reading: content.readings.map(({ source, place, minutes }) => ({ source, place, minutes })),
  };
  const ordered = inRouteOrder(content.readings);
  const sections = READING_PLACES.flatMap((place) => {
    const here = ordered.filter((reading) => reading.place === place);
    return here.length === 0
      ? []
      : [
          `## ${HEADINGS[language][place]}`,
          here
            .map((reading) => `- [[${reading.source}]] (${MINUTES[language](reading.minutes)})`)
            .join("\n"),
        ];
  });
  const body = [
    `# ${content.question}`,
    ...(content.known === "" ? [] : [`${KNOWN[language]}: ${content.known}`]),
    ...sections,
  ].join("\n\n");
  return `---\n${Yaml.stringify(frontmatter)}---\n\n${body}\n`;
};
