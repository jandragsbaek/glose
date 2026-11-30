import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { courseKey, DAYS_A_WEEK } from "@glose/contracts";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useRef, useState } from "react";

import { lessonsAWeekFromParts } from "../domain/course.ts";
import { COURSE_KEYS, courseFilesAtom, saveCourseAtom } from "../state/courses.ts";
import { isLessonsAWeek } from "./LessonTable.tsx";

const countOr = (count: number, fallback: number) =>
  count === 0 || Number.isNaN(count) ? fallback : count;

export const useLessonsAWeek = () => {
  const courseFiles = AsyncResult.getOrElse(useAtomValue(courseFilesAtom), () => []);
  const saveCourse = useAtomSet(saveCourseAtom, { mode: "promiseExit" });
  const [value, setValue] = useState(String(DAYS_A_WEEK));
  const valueRef = useRef(value);
  const touched = useRef(false);

  const savedFor = (name: string) =>
    courseFiles.find((file) => courseKey(file.name) === courseKey(name))?.lessonsAWeek ?? null;

  const take = (next: string) => {
    valueRef.current = next;
    setValue(next);
  };

  return {
    value,
    valid: isLessonsAWeek(value),
    current: () => Math.max(1, countOr(Number(valueRef.current), DAYS_A_WEEK)),
    suggest: (name: string, namedParts: ReadonlyArray<string>): number | null => {
      if (touched.current) return null;
      const suggested = savedFor(name) ?? lessonsAWeekFromParts(namedParts) ?? DAYS_A_WEEK;
      if (String(suggested) === valueRef.current) return null;
      take(String(suggested));
      return suggested;
    },
    change: (next: string): number | null => {
      touched.current = true;
      setValue(next);
      if (!isLessonsAWeek(next)) return null;
      valueRef.current = next;
      return Number(next);
    },
    saveFor: async (name: string): Promise<boolean> => {
      if (!touched.current && savedFor(name) !== null) return true;
      const exit = await saveCourse({
        payload: { name, lessonsAWeek: Number(valueRef.current) },
        reactivityKeys: COURSE_KEYS.courses,
      });
      return Exit.isSuccess(exit);
    },
  };
};
