import { parseArticle, sameFileName, toFileName } from "@glose/contracts";

import {
  comparePart,
  detailsFromMarkdown,
  lessonTitle,
  partByOrder,
  partFromName,
} from "../domain/importText.ts";
import type { Course, FromFiles, Origin } from "./CourseFields.tsx";
import type { Lesson } from "./LessonTable.tsx";

export const pathOf = (file: File) => {
  const relative = (file as File & { readonly webkitRelativePath?: string }).webkitRelativePath;
  return relative === undefined || relative === "" ? file.name : relative;
};

interface ReadLesson {
  readonly name: string;
  readonly path: string;
  readonly markdown: string;
}

export const lessonBatch = (
  read: ReadonlyArray<ReadLesson>,
  files: ReadonlyArray<File>,
  perWeek: number,
) => {
  const lessons = read.map((file, index): Lesson => {
    const named = partFromName(file.name);
    return {
      key: `${index}:${file.path}`,
      name: file.name,
      path: file.path,
      markdown: file.markdown,
      order: index,
      partByName: named !== null,
      part: named ?? partByOrder(index, perWeek),
      title: lessonTitle(file.name, file.markdown),
      words: parseArticle(file.markdown).words,
      state: "new",
      id: null,
      takenAs: null,
    };
  });
  const head = read[0];
  const file = files[0];
  if (head === undefined || file === undefined) throw new Error("A lesson batch needs a file.");
  const first = detailsFromMarkdown(head.markdown);
  const path = pathOf(file);
  const folder = path.includes("/") ? path.slice(0, path.indexOf("/")) : null;
  const found: Record<FromFiles, { readonly value: string; readonly origin: Origin }> = {
    name:
      first.container === null
        ? { value: folder ?? "", origin: "folder" }
        : { value: first.container, origin: "file" },
    family: { value: first.family ?? "", origin: "file" },
    given: { value: first.given ?? "", origin: "file" },
    year:
      first.year === null
        ? { value: String(new Date().getFullYear()), origin: "guess" }
        : { value: first.year, origin: "file" },
  };
  return {
    lessons: [...lessons].sort((a, b) => comparePart(a.part, b.part)),
    folder,
    found,
  };
};

export const isHeld = (lesson: Lesson, course: Pick<Course, "family" | "year">) =>
  lesson.state === "named" &&
  lesson.takenAs !== null &&
  sameFileName(
    `${toFileName(
      [
        course.family.trim(),
        Number(course.year.trim()),
        lesson.part,
        lesson.title.trim() === "" ? lesson.name : lesson.title.trim(),
      ].join(" "),
    )}.md`,
    lesson.takenAs.split("/").at(-1) ?? lesson.takenAs,
  );
