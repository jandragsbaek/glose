import {
  type CreateReadingList,
  isFileName,
  type Reading,
  type ReadingList,
  ReadingListNotFound,
  READING_LISTS_FOLDER,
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
import { writeKeepingFields } from "./frontmatter.ts";
import {
  bodyOf,
  firstBody,
  parseReadingListFile,
  READING_LIST_FIELDS,
  type ReadingListContent,
  renderReadingListFile,
} from "./readingListFile.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class ReadingLists extends Context.Service<
  ReadingLists,
  {
    readonly list: Effect.Effect<ReadonlyArray<ReadingList>, VaultError>;
    readonly get: (id: string) => Effect.Effect<ReadingList, ReadingListNotFound | VaultError>;
    readonly create: (input: CreateReadingList) => Effect.Effect<ReadingList, VaultError>;
    readonly addReading: (
      id: string,
      reading: Reading,
    ) => Effect.Effect<ReadingList, ReadingListNotFound | VaultError>;
  }
>()("glose/vault/ReadingLists") {}

const MARKDOWN = ".md";
const MAX_NAME = 80;

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const nameOf = (question: string): string => {
  const name = toFileName(question.replace(/[?!.]+\s*$/u, ""));
  if (name.length <= MAX_NAME) return name;
  const cut = name.slice(0, MAX_NAME);
  const space = cut.lastIndexOf(" ");
  return toFileName(space > MAX_NAME / 2 ? cut.slice(0, space) : cut);
};

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const settings = yield* Settings.Settings;
  const writing = yield* Semaphore.make(1);

  const folderOf = settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null
        ? Effect.fail(new VaultFolderNotSet())
        : Effect.succeed(path.join(vaultFolder, READING_LISTS_FOLDER)),
    ),
  );

  const fileOf = (folder: string, id: string) => path.join(folder, `${id}${MARKDOWN}`);

  const read = Effect.fn("ReadingLists.read")(function* (folder: string, id: string) {
    const file = fileOf(folder, id);
    const markdown = yield* fs.readFileString(file);
    const info = yield* fs.stat(file);
    const modified = Option.getOrElse(info.mtime, () => new Date(0)).getTime();
    return parseReadingListFile(markdown).pipe(
      Option.map((content): ReadingList => ({ id, ...content, modified })),
    );
  });

  const names = Effect.fn("ReadingLists.names")(function* (folder: string) {
    if (!(yield* fs.exists(folder))) return [];
    const entries = yield* fs.readDirectory(folder);
    return entries.filter((entry) => entry.endsWith(MARKDOWN) && !entry.startsWith("."));
  });

  const write = Effect.fn("ReadingLists.write")(function* (
    folder: string,
    id: string,
    content: ReadingListContent,
  ) {
    const file = fileOf(folder, id);
    const body = (yield* fs.exists(file))
      ? bodyOf(yield* fs.readFileString(file))
      : firstBody(content, (yield* settings.get).settings.language ?? "en");
    yield* fs.makeDirectory(folder, { recursive: true });
    yield* writeKeepingFields(
      fs,
      file,
      renderReadingListFile(content, body),
      READING_LIST_FIELDS,
      true,
    );
    const written = yield* read(folder, id);
    if (Option.isNone(written)) return yield* Effect.die(`Reading list ${id} did not read back.`);
    return written.value;
  });

  const get = Effect.fn("ReadingLists.get")(function* (id: string) {
    const folder = yield* folderOf;
    const notFound = new ReadingListNotFound({ id });
    if (!isFileName(id)) return yield* notFound;
    if (!(yield* fs.exists(fileOf(folder, id)).pipe(Effect.mapError(storageError)))) {
      return yield* notFound;
    }
    const list = yield* read(folder, id).pipe(Effect.mapError(storageError));
    return yield* Option.match(list, {
      onNone: () => Effect.fail(notFound),
      onSome: Effect.succeed,
    });
  });

  const freeName = Effect.fn("ReadingLists.freeName")(function* (folder: string, question: string) {
    const base = nameOf(question) || "Reading list";
    const taken = yield* names(folder);
    for (let n = 1; ; n++) {
      const id = n === 1 ? base : `${base} ${n}`;
      if (!taken.some((entry) => sameFileName(entry, `${id}${MARKDOWN}`))) return id;
    }
  });

  return ReadingLists.of({
    list: Effect.gen(function* () {
      const folder = yield* folderOf;
      const entries = yield* names(folder).pipe(Effect.mapError(storageError));
      const lists = yield* Effect.forEach(
        entries,
        (entry) => read(folder, entry.slice(0, -MARKDOWN.length)).pipe(Effect.option),
        { concurrency: 8 },
      );
      return lists
        .flatMap((list) => Option.toArray(Option.flatten(list)))
        .sort((a, b) => b.modified - a.modified);
    }),

    get,

    create: Effect.fn("ReadingLists.create")(
      function* ({ question, known, from }) {
        const folder = yield* folderOf;
        const id = yield* freeName(folder, question).pipe(Effect.mapError(storageError));
        return yield* write(folder, id, { question, known, readings: [], from: from ?? null }).pipe(
          Effect.mapError(storageError),
        );
      },
      (effect) => writing.withPermit(effect),
    ),

    addReading: Effect.fn("ReadingLists.addReading")(
      function* (id, reading) {
        const list = yield* get(id);
        if (list.readings.some((other) => sameFileName(other.source, reading.source))) return list;
        const folder = yield* folderOf;
        return yield* write(folder, list.id, {
          question: list.question,
          known: list.known,
          readings: [...list.readings, reading],
          from: list.from,
        }).pipe(Effect.mapError(storageError));
      },
      (effect) => writing.withPermit(effect),
    ),
  });
});

export const layer = Layer.effect(ReadingLists, make);
