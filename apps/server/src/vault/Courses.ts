import {
  type CourseFile,
  courseKey,
  COURSES_FOLDER,
  type SaveCourse,
  sameFileName,
  StorageError,
  toFileName,
  VaultFolderNotSet,
} from "@glose/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as Settings from "../settings/Settings.ts";
import {
  bodyOf,
  COURSE_FIELDS,
  type CourseFileContent,
  parseCourseFile,
  renderCourseFile,
} from "./courseFile.ts";
import { writeKeepingFields } from "./frontmatter.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class Courses extends Context.Service<
  Courses,
  {
    readonly list: Effect.Effect<ReadonlyArray<CourseFile>, VaultError>;
    readonly save: (input: SaveCourse) => Effect.Effect<CourseFile, VaultError>;
  }
>()("glose/vault/Courses") {}

const MARKDOWN = ".md";

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

interface Found {
  readonly entry: string;
  readonly course: CourseFileContent;
}

interface Shelf {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
}

const entries = Effect.fn("Courses.entries")(function* ({ fs }: Shelf, folder: string) {
  if (!(yield* fs.exists(folder))) return [];
  return (yield* fs.readDirectory(folder))
    .filter((entry) => entry.toLowerCase().endsWith(MARKDOWN) && !entry.startsWith("."))
    .sort((a, b) => a.localeCompare(b));
});

const readCourse = ({ fs, path }: Shelf, folder: string, entry: string) =>
  fs.readFileString(path.join(folder, entry)).pipe(
    Effect.map((markdown) =>
      Option.map(parseCourseFile(markdown), (course): Found => ({ entry, course })),
    ),
    Effect.orElseSucceed(() => Option.none<Found>()),
  );

const firstOfEachCourse = (read: ReadonlyArray<Option.Option<Found>>) => {
  const seen = new Set<string>();
  return read.flatMap(Option.toArray).filter(({ course }) => {
    const key = courseKey(course.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const found = Effect.fn("Courses.found")(function* (shelf: Shelf, folder: string) {
  const read = yield* Effect.forEach(
    yield* entries(shelf, folder),
    (entry) => readCourse(shelf, folder, entry),
    { concurrency: 8 },
  );
  return firstOfEachCourse(read);
});

const freeEntry = (taken: ReadonlyArray<string>, name: string) => {
  const named = toFileName(name);
  const base = named === "" ? "Course" : named;
  for (let n = 1; ; n++) {
    const entry = `${n === 1 ? base : `${base} ${n}`}${MARKDOWN}`;
    if (!taken.some((other) => sameFileName(other, entry))) return entry;
  }
};

const writeCourse = Effect.fnUntraced(function* (
  shelf: Shelf,
  folder: string,
  { name, lessonsAWeek }: SaveCourse,
) {
  const { fs, path } = shelf;
  const own = (yield* found(shelf, folder)).find(
    ({ course }) => courseKey(course.name) === courseKey(name),
  );
  const entry = own?.entry ?? freeEntry(yield* entries(shelf, folder), name);
  const file = path.join(folder, entry);
  const body = own === undefined ? "" : bodyOf(yield* fs.readFileString(file));
  const course: CourseFile = { name: own?.course.name ?? name, lessonsAWeek };
  yield* fs.makeDirectory(folder, { recursive: true });
  yield* writeKeepingFields(fs, {
    file,
    rendered: renderCourseFile(course, body),
    owned: COURSE_FIELDS,
    created: true,
  });
  return course;
});

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const settings = yield* Settings.Settings;
  const writing = yield* Semaphore.make(1);
  const shelf: Shelf = { fs, path };

  const folderOf = settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null
        ? Effect.fail(new VaultFolderNotSet())
        : Effect.succeed(path.join(vaultFolder, COURSES_FOLDER)),
    ),
  );

  return Courses.of({
    list: Effect.gen(function* () {
      const folder = yield* folderOf;
      const courses = yield* found(shelf, folder).pipe(Effect.mapError(storageError));
      return courses.flatMap(({ course: { name, lessonsAWeek } }) =>
        lessonsAWeek === null ? [] : [{ name, lessonsAWeek }],
      );
    }),

    save: Effect.fn("Courses.save")(
      function* (input) {
        const folder = yield* folderOf;
        return yield* writeCourse(shelf, folder, input).pipe(Effect.mapError(storageError));
      },
      (effect) => writing.withPermit(effect),
    ),
  });
});

export const layer = Layer.effect(Courses, make);
