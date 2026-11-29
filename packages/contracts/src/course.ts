import * as Schema from "effect/Schema";

export const COURSES_FOLDER = "Courses";

export const DAYS_A_WEEK = 5;

export const MOST_LESSONS_A_WEEK = 99;

export const courseKey = (name: string): string => name.trim().toLocaleLowerCase("und");

export const LessonsAWeek = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 1, maximum: MOST_LESSONS_A_WEEK })),
);

export const CourseFile = Schema.Struct({
  name: Schema.String,
  lessonsAWeek: LessonsAWeek,
});
export type CourseFile = typeof CourseFile.Type;

export const SaveCourse = Schema.Struct({
  name: Schema.Trim.pipe(Schema.check(Schema.isNonEmpty())),
  lessonsAWeek: LessonsAWeek,
});
export type SaveCourse = typeof SaveCourse.Type;
