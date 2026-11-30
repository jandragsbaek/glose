import {
  type AddVideo,
  BOOK_TEXT_DETAILS,
  VaultFolderNotSet,
  hasOwnText,
  type ImportText,
  PassageRefused,
  type ReadingStart,
  nextReadingStep,
  type ReadingStep,
  type Source,
  type SetLessonVideo,
  type SourceDetails,
  NotALesson,
  SourceNameTaken,
  SourceNotFound,
  StorageError,
  fileNameKey,
  isFileName,
  toFileName,
  videoAddress,
  VideoNotFound,
  youtubeId,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as Settings from "../settings/Settings.ts";
import { writeFileAtomic } from "../storage.ts";
import type { NotAVideoFile } from "./courseVideoFiles.ts";
import { writeKeepingFields } from "./frontmatter.ts";
import { lessonVideos } from "./lessonVideos.ts";
import { type Marked, sourceArticles } from "./sourceArticles.ts";
import { sourceEnds } from "./sourceEnds.ts";
import {
  FRONTMATTER,
  parseSourceFile,
  renderSourceFile,
  SOURCE_FIELDS,
  type SourceFileContent,
} from "./sourceFile.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class Sources extends Context.Service<
  Sources,
  {
    readonly list: Effect.Effect<ReadonlyArray<Source>, VaultError>;
    readonly get: (id: string) => Effect.Effect<Source, SourceNotFound | VaultError>;
    readonly create: (
      details: SourceDetails,
    ) => Effect.Effect<Source, SourceNameTaken | VaultError>;
    readonly saveFreeText: (input: {
      readonly id: string;
      readonly freeText: string;
      readonly finish: boolean;
    }) => Effect.Effect<Source, SourceNotFound | VaultError>;
    readonly chooseStart: (input: {
      readonly id: string;
      readonly start: ReadingStart;
    }) => Effect.Effect<Source, SourceNotFound | VaultError>;
    readonly startOver: (input: {
      readonly id: string;
      readonly start: ReadingStart | null;
    }) => Effect.Effect<Source, SourceNotFound | VaultError>;
    readonly remove: (id: string) => Effect.Effect<void, SourceNotFound | VaultError>;
    readonly advance: (input: {
      readonly id: string;
      readonly from: ReadingStep;
    }) => Effect.Effect<Source, SourceNotFound | VaultError>;
    readonly importText: (input: ImportText) => Effect.Effect<Source, SourceNameTaken | VaultError>;
    readonly addVideo: (
      input: AddVideo,
    ) => Effect.Effect<Source, SourceNameTaken | VideoNotFound | VaultError>;
    readonly setLessonVideo: (
      input: SetLessonVideo,
    ) => Effect.Effect<Source, SourceNotFound | NotALesson | VaultError>;
    readonly saveLessonVideoFile: (input: {
      readonly id: string;
      readonly name: string;
      readonly body: Stream.Stream<Uint8Array, unknown>;
    }) => Effect.Effect<Source, SourceNotFound | NotALesson | NotAVideoFile | VaultError>;
    readonly lessonVideoFile: (id: string) => Effect.Effect<string, SourceNotFound | VaultError>;
    readonly freeId: (
      details: Pick<ImportText, "familyName" | "firstPublished" | "title" | "kind" | "part">,
    ) => Effect.Effect<string | null, VaultError>;
    readonly setPlace: (input: {
      readonly id: string;
      readonly place: number;
    }) => Effect.Effect<Source, SourceNotFound | VaultError>;
    readonly articleText: (
      id: string,
    ) => Effect.Effect<string, SourceNotFound | PassageRefused | VaultError>;
    readonly markPassage: (input: {
      readonly id: string;
      readonly paragraph: number;
      readonly start: number;
      readonly end: number;
    }) => Effect.Effect<Marked, SourceNotFound | PassageRefused | VaultError>;
    readonly removePassage: (input: {
      readonly id: string;
      readonly passage: string;
      readonly text?: string;
      readonly at?: number;
    }) => Effect.Effect<Marked, SourceNotFound | PassageRefused | VaultError>;
    readonly setPassageWords: (input: {
      readonly id: string;
      readonly passage: string;
      readonly words: string;
      readonly text?: string;
      readonly at?: number;
    }) => Effect.Effect<Marked, SourceNotFound | PassageRefused | VaultError>;
  }
>()("glose/Sources") {}

const MARKDOWN = ".md";

const FIRST_KIND = /^glose:[ \t]*([\w-]+)[ \t]*(?:\r?\n|$)/u;

const cannotBeSource = (markdown: string): boolean => {
  const frontmatter = FRONTMATTER.exec(markdown)?.[1];
  if (frontmatter === undefined) return true;
  if (/[\\!]/u.test(frontmatter)) return false;
  if (!frontmatter.includes("glose")) return true;
  const kind = FIRST_KIND.exec(frontmatter)?.[1];
  return kind !== undefined && kind !== "source";
};

export const ARTICLES_DIR = "Articles";

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

interface Shelf {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly vaultFolder: Effect.Effect<string, VaultError>;
  readonly writing: Semaphore.Semaphore;
}

interface Library extends Shelf {
  readonly fileOf: (folder: string, id: string) => string;
  readonly articleOf: (folder: string, id: string) => string;
  readonly readSource: ReturnType<typeof readSourceIn>;
  readonly writeSource: ReturnType<typeof writeSourceIn>;
  readonly get: ReturnType<typeof getIn>;
}

const fileIn =
  ({ path }: Shelf) =>
  (folder: string, id: string) =>
    path.join(folder, `${id}${MARKDOWN}`);

const articleIn =
  ({ path }: Shelf) =>
  (folder: string, id: string) =>
    path.join(folder, ARTICLES_DIR, `${id}${MARKDOWN}`);

const readSourceIn = ({ fs, fileOf, articleOf }: Pick<Library, "fs" | "fileOf" | "articleOf">) =>
  Effect.fn("Sources.readSource")(function* (folder: string, id: string) {
    const file = fileOf(folder, id);
    const markdown = yield* fs.readFileString(file);
    if (cannotBeSource(markdown)) return Option.none<Source>();
    const info = yield* fs.stat(file);
    const modified = Option.getOrElse(info.mtime, () => new Date(0)).getTime();
    const created = Option.getOrNull(info.birthtime)?.getTime() ?? 0;
    const content = parseSourceFile(markdown);
    const hasText =
      Option.isSome(content) && hasOwnText(content.value.kind)
        ? yield* fs.exists(articleOf(folder, id))
        : false;
    return content.pipe(
      Option.map((found): Source => ({
        id,
        ...found,
        hasText,
        modified,
        added: found.added ?? (created > 0 ? created : modified),
      })),
    );
  });

const isFile = ({ fs }: Shelf, file: string) =>
  fs.stat(file).pipe(
    Effect.map((info) => info.type === "File"),
    Effect.orElseSucceed(() => false),
  );

const listedSource = (library: Library, folder: string, id: string) =>
  library
    .readSource(folder, id)
    .pipe(
      Effect.catch((error) =>
        isFile(library, library.fileOf(folder, id)).pipe(
          Effect.flatMap((file) => (file ? Effect.fail(error) : Effect.succeed(Option.none()))),
        ),
      ),
    );

const writeSourceIn = ({ fs, fileOf, readSource }: Pick<Library, "fs" | "fileOf" | "readSource">) =>
  Effect.fn("Sources.writeSource")(function* (
    folder: string,
    id: string,
    content: SourceFileContent,
  ) {
    yield* writeKeepingFields(fs, {
      file: fileOf(folder, id),
      rendered: renderSourceFile(content),
      owned: SOURCE_FIELDS,
      created: false,
    });
    const written = yield* readSource(folder, id);
    if (Option.isNone(written)) return yield* Effect.die(`Source ${id} did not read back.`);
    return written.value;
  });

const getIn = ({
  fs,
  vaultFolder,
  fileOf,
  readSource,
}: Pick<Library, "fs" | "vaultFolder" | "fileOf" | "readSource">) =>
  Effect.fn("Sources.get")(function* (id: string) {
    const folder = yield* vaultFolder;
    const notFound = new SourceNotFound({ id });
    if (!isFileName(id)) return yield* notFound;
    if (!(yield* fs.exists(fileOf(folder, id)).pipe(Effect.mapError(storageError)))) {
      return yield* notFound;
    }
    const source = yield* readSource(folder, id).pipe(Effect.mapError(storageError));
    return yield* Option.match(source, {
      onNone: () => Effect.fail(notFound),
      onSome: Effect.succeed,
    });
  });

interface Naming {
  readonly familyName: string;
  readonly firstPublished: number | null;
  readonly title: string;
  readonly part: string | null;
}

const newId = Effect.fn("Sources.newId")(function* (
  { fs }: Shelf,
  folder: string,
  { part, ...details }: Naming,
) {
  const id = toFileName(
    [details.familyName, details.firstPublished, part, details.title]
      .filter((piece) => piece !== null)
      .join(" "),
  );
  const existing = yield* fs.readDirectory(folder).pipe(Effect.mapError(storageError));
  const wanted = fileNameKey(`${id}${MARKDOWN}`);
  if (id === "" || existing.some((entry) => fileNameKey(entry) === wanted)) {
    return yield* new SourceNameTaken({ fileName: `${id}${MARKDOWN}` });
  }
  return id;
});

const naming = (
  details: Pick<ImportText, "familyName" | "firstPublished" | "title" | "kind" | "part">,
): Naming => ({
  familyName: details.familyName,
  firstPublished: details.firstPublished,
  title: details.title,
  part: details.kind === "lesson" ? details.part : null,
});

const chosenStep = (source: Source, start: ReadingStart): ReadingStep => {
  if (source.readingStep === "read") return nextReadingStep(start, "read", source.kind);
  if (start !== "write" && source.readingStep === "free-text") {
    return nextReadingStep(start, "free-text");
  }
  return source.readingStep;
};

const createIn = (library: Library) =>
  Effect.fn("Sources.create")(function* (details: SourceDetails) {
    const folder = yield* library.vaultFolder;
    const id = yield* newId(library, folder, { ...details, part: null });
    return yield* library
      .writeSource(folder, id, {
        ...details,
        ...BOOK_TEXT_DETAILS,
        videoLink: null,
        videoFile: null,
        readingPlace: null,
        readingStep: "free-text",
        readingStart: null,
        freeText: "",
        added: yield* Clock.currentTimeMillis,
      })
      .pipe(Effect.mapError(storageError));
  });

const saveFreeTextIn = ({ vaultFolder, writeSource, get, writing }: Library) =>
  Effect.fn("Sources.saveFreeText")(
    function* ({
      id,
      freeText,
      finish,
    }: {
      readonly id: string;
      readonly freeText: string;
      readonly finish: boolean;
    }) {
      const source = yield* get(id);
      const folder = yield* vaultFolder;
      const readingStep =
        finish && source.readingStep === "free-text"
          ? nextReadingStep(source.readingStart, "free-text", source.kind)
          : source.readingStep;
      return yield* writeSource(folder, id, { ...source, freeText, readingStep }).pipe(
        Effect.mapError(storageError),
      );
    },
    (effect) => writing.withPermit(effect),
  );

const chooseStartIn = ({ vaultFolder, writeSource, get, writing }: Library) =>
  Effect.fn("Sources.chooseStart")(
    function* ({ id, start }: { readonly id: string; readonly start: ReadingStart }) {
      const source = yield* get(id);
      const folder = yield* vaultFolder;
      const readingStep = chosenStep(source, start);
      return yield* writeSource(folder, id, { ...source, readingStart: start, readingStep }).pipe(
        Effect.mapError(storageError),
      );
    },
    (effect) => writing.withPermit(effect),
  );

const advanceIn = ({ vaultFolder, writeSource, get, writing }: Library) =>
  Effect.fn("Sources.advance")(
    function* ({ id, from }: { readonly id: string; readonly from: ReadingStep }) {
      const source = yield* get(id);
      if (source.readingStep !== from) return source;
      const folder = yield* vaultFolder;
      return yield* writeSource(folder, id, {
        ...source,
        readingStep: nextReadingStep(source.readingStart, from, source.kind),
      }).pipe(Effect.mapError(storageError));
    },
    (effect) => writing.withPermit(effect),
  );

const freeIdIn = (library: Library) =>
  Effect.fn("Sources.freeId")(function* (
    details: Pick<ImportText, "familyName" | "firstPublished" | "title" | "kind" | "part">,
  ) {
    const folder = yield* library.vaultFolder;
    const id = yield* newId(library, folder, naming(details)).pipe(
      Effect.catchTags({ SourceNameTaken: () => Effect.succeed(null) }),
    );
    if (id === null) return null;
    const article = yield* library.fs
      .exists(library.articleOf(folder, id))
      .pipe(Effect.mapError(storageError));
    return article ? null : id;
  });

const importTextIn = (library: Library) =>
  Effect.fn("Sources.importText")(function* ({ markdown, videoLink, ...details }: ImportText) {
    const { fs, path, articleOf } = library;
    const folder = yield* library.vaultFolder;
    const id = yield* newId(library, folder, naming(details));
    const articles = path.join(folder, ARTICLES_DIR);
    if (yield* fs.exists(articleOf(folder, id)).pipe(Effect.mapError(storageError))) {
      return yield* new SourceNameTaken({ fileName: `${ARTICLES_DIR}/${id}${MARKDOWN}` });
    }
    yield* fs.makeDirectory(articles, { recursive: true }).pipe(Effect.mapError(storageError));
    yield* writeFileAtomic(fs, articleOf(folder, id), markdown.replaceAll("\r\n", "\n")).pipe(
      Effect.mapError(storageError),
    );
    return yield* library
      .writeSource(folder, id, {
        ...details,
        kind: hasOwnText(details.kind) ? details.kind : "article",
        videoLink: details.kind === "lesson" ? (videoLink ?? null) : null,
        videoFile: null,
        readingPlace: null,
        readingStep: "read",
        readingStart: null,
        freeText: "",
        added: yield* Clock.currentTimeMillis,
      })
      .pipe(Effect.mapError(storageError));
  });

const addVideoIn = (library: Library) =>
  Effect.fn("Sources.addVideo")(function* ({ url, container, ...details }: AddVideo) {
    const video = youtubeId(url);
    if (video === null) return yield* new VideoNotFound({ reason: "not-youtube" });
    const folder = yield* library.vaultFolder;
    const id = yield* newId(library, folder, { ...details, part: null });
    return yield* library
      .writeSource(folder, id, {
        ...BOOK_TEXT_DETAILS,
        edition: null,
        editionYear: null,
        publisher: null,
        translator: null,
        ...details,
        kind: "video",
        container,
        url: videoAddress(video),
        videoLink: null,
        videoFile: null,
        readingPlace: null,
        readingStep: "free-text",
        readingStart: null,
        freeText: "",
        added: yield* Clock.currentTimeMillis,
      })
      .pipe(Effect.mapError(storageError));
  });

const setPlaceIn = ({ vaultFolder, writeSource, get, writing }: Library) =>
  Effect.fn("Sources.setPlace")(
    function* ({ id, place }: { readonly id: string; readonly place: number }) {
      const source = yield* get(id);
      if (source.readingPlace === place) return source;
      const folder = yield* vaultFolder;
      return yield* writeSource(folder, id, { ...source, readingPlace: place }).pipe(
        Effect.mapError(storageError),
      );
    },
    (effect) => writing.withPermit(effect),
  );

const libraryOf = (shelf: Shelf): Library => {
  const fileOf = fileIn(shelf);
  const articleOf = articleIn(shelf);
  const readSource = readSourceIn({ fs: shelf.fs, fileOf, articleOf });
  const writeSource = writeSourceIn({ fs: shelf.fs, fileOf, readSource });
  const get = getIn({ fs: shelf.fs, vaultFolder: shelf.vaultFolder, fileOf, readSource });
  return { ...shelf, fileOf, articleOf, readSource, writeSource, get };
};

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const settings = yield* Settings.Settings;

  const writing = yield* Semaphore.make(1);

  const vaultFolder = settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null ? Effect.fail(new VaultFolderNotSet()) : Effect.succeed(vaultFolder),
    ),
  );
  const library = libraryOf({ fs, path, vaultFolder, writing });
  const { get, writeSource, fileOf, articleOf } = library;

  return Sources.of({
    list: Effect.gen(function* () {
      const folder = yield* vaultFolder;
      const names = (yield* fs.readDirectory(folder).pipe(Effect.mapError(storageError)))
        .filter((entry) => entry.endsWith(MARKDOWN))
        .map((entry) => entry.slice(0, -MARKDOWN.length));
      const sources = yield* Effect.forEach(names, (name) => listedSource(library, folder, name), {
        concurrency: 16,
      }).pipe(Effect.mapError(storageError));
      return sources
        .flatMap((source) => Option.toArray(source))
        .sort((a, b) => b.modified - a.modified);
    }),
    get,
    create: createIn(library),
    saveFreeText: saveFreeTextIn(library),
    chooseStart: chooseStartIn(library),
    ...sourceEnds({ fs, path, vaultFolder, get, writeSource, fileOf, articleOf, writing }),
    advance: advanceIn(library),
    freeId: freeIdIn(library),
    importText: importTextIn(library),
    addVideo: addVideoIn(library),
    setPlace: setPlaceIn(library),
    ...lessonVideos({ fs, path, vaultFolder, get, writeSource, writing }),
    ...sourceArticles({ fs, vaultFolder, get, articleOf, writing }),
  });
});

export const layer = Layer.effect(Sources, make);
