import { type CourseFile, MOST_LESSONS_A_WEEK } from "@glose/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Yaml from "yaml";

import { FRONTMATTER, parseYaml } from "./sourceFile.ts";

const CourseFrontmatter = Schema.Struct({
  glose: Schema.Literal("course"),
  name: Schema.Union([Schema.String, Schema.Number]),
  "lessons-a-week": Schema.optionalKey(Schema.NullOr(Schema.Unknown)),
});
const decodeFrontmatter = Schema.decodeUnknownOption(CourseFrontmatter);

export const COURSE_FIELDS: ReadonlySet<string> = new Set(Object.keys(CourseFrontmatter.fields));

const lessonsAWeekOf = (value: unknown): number | null => {
  const number = typeof value === "string" ? Number(value.trim()) : value;
  return typeof number === "number" &&
    Number.isInteger(number) &&
    number >= 1 &&
    number <= MOST_LESSONS_A_WEEK
    ? number
    : null;
};

export interface CourseFileContent {
  readonly name: string;
  readonly lessonsAWeek: number | null;
}

export const parseCourseFile = (markdown: string): Option.Option<CourseFileContent> => {
  const match = FRONTMATTER.exec(markdown.replaceAll(/\r\n?/gu, "\n"));
  if (match === null) return Option.none();
  return decodeFrontmatter(parseYaml(match[1] ?? "")).pipe(
    Option.flatMap((data) => {
      const name = String(data.name).trim();
      return name === ""
        ? Option.none()
        : Option.some({ name, lessonsAWeek: lessonsAWeekOf(data["lessons-a-week"]) });
    }),
  );
};

export const bodyOf = (markdown: string): string =>
  FRONTMATTER.exec(markdown.replaceAll(/\r\n?/gu, "\n"))?.[2] ?? "";

export const renderCourseFile = (course: CourseFile, body: string): string =>
  `---\n${Yaml.stringify({
    glose: "course",
    name: course.name,
    "lessons-a-week": course.lessonsAWeek,
  })}---\n${body}`;
