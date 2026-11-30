import { BOOK_TEXT_DETAILS, type ImportText } from "@glose/contracts";

import { byFileName, isMarkdownName } from "../domain/importText.ts";
import type { Messages } from "../i18n/en.ts";
import type { Course, CourseField, FromFiles, Origin, Say } from "./CourseFields.tsx";
import { lessonBatch, pathOf } from "./lessonBatch.ts";
import type { Lesson } from "./LessonTable.tsx";
import type { useLessonsAWeek } from "./lessonsAWeek.ts";
import { blank, PART, readFiles, type TextFile, YEAR } from "./textImport.tsx";

export const FROM_FILES = [
  "name",
  "family",
  "given",
  "year",
] as const satisfies ReadonlyArray<FromFiles>;

export type Origins = Partial<Record<FromFiles, Origin>>;
export type PerWeekState = ReturnType<typeof useLessonsAWeek>;
export type Read = ReadonlyArray<TextFile & { readonly path: string }>;
export type Found = ReturnType<typeof lessonBatch>["found"];

const withPaths = (texts: ReadonlyArray<TextFile>, files: ReadonlyArray<File>): Read =>
  texts.flatMap((text, index) => {
    const file = files[index];
    return file === undefined ? [] : [{ ...text, path: pathOf(file) }];
  });

export const readLessons = async (
  files: ReadonlyArray<File>,
): Promise<
  { readonly say: Say } | { readonly markdown: ReadonlyArray<File>; readonly read: Read }
> => {
  const markdown = files.filter((file) => isMarkdownName(file.name));
  if (markdown.length === 0) return { say: (m) => m.lessons.noMarkdown };
  const texts = await readFiles(markdown);
  const empty = texts.filter((text) => text.markdown.trim() === "").map((text) => text.name);
  if (empty.length > 0) return { say: (m) => m.lessons.emptyFiles(empty.join(", ")) };
  return { markdown, read: byFileName(withPaths(texts, markdown)) };
};

export const withoutOrigin = (origins: Origins, key: CourseField): Origins =>
  Object.fromEntries(Object.entries(origins).filter(([name]) => name !== key));

export const courseProblems = (course: Course) => {
  const found: Partial<Record<CourseField, Say>> = {};
  if (course.name.trim() === "") found.name = (m) => m.importText.needField;
  if (course.family.trim() === "") found.family = (m) => m.importText.needField;
  if (!YEAR.test(course.year.trim())) {
    found.year =
      course.year.trim() === "" ? (m) => m.importText.needField : (m) => m.addSource.yearInvalid;
  }
  return found;
};

export const lessonPayload = (course: Course, lesson: Lesson): ImportText => ({
  ...BOOK_TEXT_DETAILS,
  kind: "lesson",
  familyName: course.family.trim(),
  givenName: blank(course.given),
  title: lesson.title.trim() === "" ? lesson.name : lesson.title.trim(),
  firstPublished: Number(course.year.trim()),
  edition: null,
  editionYear: null,
  publisher: null,
  translator: null,
  container: course.name.trim(),
  part: lesson.part,
  url: blank(course.url),
  markdown: lesson.markdown,
});

export const partChecks = (lessons: ReadonlyArray<Lesson>, t: Messages) => {
  const badParts = lessons.filter((lesson) => !PART.test(lesson.part));
  const clashes = new Set(
    lessons
      .map((lesson) => lesson.part)
      .filter((part, index, parts) => parts.indexOf(part) !== index),
  );
  const partProblems = [
    badParts.length > 0 ? t.lessons.badPart : null,
    clashes.size > 0 ? t.lessons.clash([...clashes].join(", ")) : null,
  ].filter((line): line is string => line !== null);
  return { clashes, partProblems };
};

export const batchOf = (
  files: { readonly read: Read; readonly markdown: ReadonlyArray<File> },
  perWeek: PerWeekState,
  name: { readonly fromFiles: boolean; readonly typed: string },
) => {
  const first = lessonBatch(files.read, files.markdown, perWeek.current());
  const suggested = perWeek.suggest(
    name.fromFiles ? first.found.name.value : name.typed,
    first.lessons.filter((lesson) => lesson.partByName).map((lesson) => lesson.part),
  );
  const batch = suggested === null ? first : lessonBatch(files.read, files.markdown, suggested);
  return { lessons: batch.lessons, folder: batch.folder, found: first.found };
};
