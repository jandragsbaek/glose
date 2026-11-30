import {
  type BookPassage,
  BookPassageInUse,
  BookPassageNotFound,
  type CreateBookPassage,
  type Language,
  isFileName,
  isPageNumber,
  linkKey,
  localDay,
  pageOrder,
  passageFileTitle,
  PASSAGES_FOLDER,
  StorageError,
  type SourceNotFound,
  type UpdateBookPassage,
  VaultFolderNotSet,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as Settings from "../settings/Settings.ts";
import { writeFileAtomic } from "../storage.ts";
import {
  linkedNames,
  type PassageFile,
  parsePassageFile,
  passageCite,
  refreshFootnotes,
  renderPassageFile,
} from "./passageFile.ts";
import * as Sources from "./Sources.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class Passages extends Context.Service<
  Passages,
  {
    readonly list: (
      source: string,
    ) => Effect.Effect<ReadonlyArray<BookPassage>, SourceNotFound | VaultError>;
    readonly get: (id: string) => Effect.Effect<BookPassage, BookPassageNotFound | VaultError>;
    readonly create: (
      input: CreateBookPassage,
    ) => Effect.Effect<BookPassage, SourceNotFound | VaultError>;
    readonly update: (
      input: UpdateBookPassage,
    ) => Effect.Effect<BookPassage, BookPassageNotFound | VaultError>;
    readonly remove: (
      id: string,
    ) => Effect.Effect<void, BookPassageNotFound | BookPassageInUse | VaultError>;
  }
>()("glose/vault/Passages") {}

const MARKDOWN = ".md";

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const numberedPage = (page: string | null): number | null =>
  page !== null && isPageNumber(page) ? pageOrder(page) : null;

interface Kept {
  readonly passage: BookPassage;
  readonly born: number;
}

const pageFirst = (pa: number | null, pb: number | null): number => {
  if (pa === null) return 1;
  if (pb === null) return -1;
  return pa - pb;
};

const inPageOrder = (a: Kept, b: Kept): number => {
  const [pa, pb] = [numberedPage(a.passage.page), numberedPage(b.passage.page)];
  if (pa !== pb) return pageFirst(pa, pb);
  const byBirth = a.born - b.born;
  if (byBirth === 0 || Number.isNaN(byBirth)) {
    return a.passage.id.localeCompare(b.passage.id, "en");
  }
  return byBirth;
};

interface Store {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
}

interface Shelf extends Store {
  readonly sources: Sources.Sources["Service"];
  readonly vaultFolder: Effect.Effect<string, VaultError>;
  readonly language: Effect.Effect<Language, StorageError>;
}

interface NoteLinks {
  readonly id: string;
  readonly markdown: string;
  readonly links: ReadonlySet<string>;
}

const folderOf = ({ path }: Store, vault: string) => path.join(vault, PASSAGES_FOLDER);

const fileOf = (store: Store, vault: string, id: string) =>
  store.path.join(folderOf(store, vault), `${id}${MARKDOWN}`);

const markdownNames = Effect.fn("Passages.markdownNames")(function* (
  { fs }: Store,
  folder: string,
) {
  if (!(yield* fs.exists(folder))) return [];
  const entries = yield* fs.readDirectory(folder);
  return entries.filter((entry) => entry.endsWith(MARKDOWN) && !entry.startsWith("."));
});

const readMarkdown = ({ fs, path }: Store, folder: string, entry: string) =>
  fs
    .readFileString(path.join(folder, entry))
    .pipe(Effect.map((markdown) => ({ id: entry.slice(0, -MARKDOWN.length), markdown })));

const markdownFiles = Effect.fn("Passages.markdownFiles")(function* (store: Store, folder: string) {
  const names = yield* markdownNames(store, folder);
  return yield* Effect.forEach(names, (entry) => readMarkdown(store, folder, entry), {
    concurrency: 16,
  });
});

const citingNotes = Effect.fn("Passages.citingNotes")(function* (store: Store, vault: string) {
  const notes = yield* markdownFiles(store, vault);
  return notes.map(({ id, markdown }): NoteLinks => ({
    id,
    markdown,
    links: linkedNames(markdown),
  }));
});

const bornOf = (info: FileSystem.File.Info): number =>
  Option.getOrNull(info.birthtime)?.getTime() ?? Option.getOrNull(info.mtime)?.getTime() ?? 0;

const allPassages = Effect.fn("Passages.all")(function* (store: Store, vault: string) {
  const files = yield* markdownFiles(store, folderOf(store, vault));
  const parsed = files.flatMap(({ id, markdown }) => {
    const file = parsePassageFile(markdown);
    return file === null ? [] : [{ id, file }];
  });
  return yield* Effect.forEach(parsed, (found) =>
    store.fs
      .stat(fileOf(store, vault, found.id))
      .pipe(Effect.map((info) => ({ ...found, born: bornOf(info) }))),
  );
});

const withUse = (id: string, file: PassageFile, usedBy: ReadonlyArray<string>): BookPassage => ({
  id,
  source: file.source,
  page: file.page,
  words: file.words,
  yourWords: file.yourWords,
  created: file.created,
  usedBy,
});

const citedBy = (
  notes: ReadonlyArray<{ readonly id: string; readonly links: ReadonlySet<string> }>,
) => {
  const byLink = new Map<string, Array<string>>();
  for (const note of notes) {
    for (const link of note.links) {
      const citing = byLink.get(link);
      if (citing === undefined) byLink.set(link, [note.id]);
      else citing.push(note.id);
    }
  }
  return (id: string): ReadonlyArray<string> => byLink.get(linkKey(id)) ?? [];
};

const read = Effect.fn("Passages.read")(function* (store: Store, vault: string, id: string) {
  const notFound = new BookPassageNotFound({ id });
  if (!isFileName(id)) return yield* notFound;
  const file = fileOf(store, vault, id);
  if (!(yield* store.fs.exists(file).pipe(Effect.mapError(storageError)))) return yield* notFound;
  const parsed = parsePassageFile(
    yield* store.fs.readFileString(file).pipe(Effect.mapError(storageError)),
  );
  if (parsed === null) return yield* notFound;
  const notes = yield* citingNotes(store, vault).pipe(Effect.mapError(storageError));
  const usedBy = notes.filter((note) => note.links.has(linkKey(id))).map((note) => note.id);
  return { passage: withUse(id, parsed, usedBy), file: parsed, notes };
});

const freeId = Effect.fn("Passages.freeId")(function* (
  store: Store,
  vault: string,
  passage: Pick<PassageFile, "source" | "page" | "words">,
) {
  const taken = new Set(
    (yield* markdownNames(store, folderOf(store, vault))).map((entry) =>
      linkKey(entry.slice(0, -MARKDOWN.length)),
    ),
  );
  const wordCount = passage.words.split(/\s+/u).filter((word) => word !== "").length;
  for (let more = 0; more <= wordCount; more++) {
    const id = passageFileTitle(passage, more);
    if (!taken.has(linkKey(id))) return id;
  }
  const base = passageFileTitle(passage, wordCount);
  let n = 2;
  while (taken.has(linkKey(`${base} ${n}`))) n++;
  return `${base} ${n}`;
});

const list = Effect.fn("Passages.list")(function* (shelf: Shelf, asked: string) {
  const source = yield* shelf.sources.get(asked);
  const vault = yield* shelf.vaultFolder;
  const passages = yield* allPassages(shelf, vault).pipe(Effect.mapError(storageError));
  const usedBy = citedBy(yield* citingNotes(shelf, vault).pipe(Effect.mapError(storageError)));
  const sourceKey = linkKey(source.id);
  return passages
    .filter(({ file }) => linkKey(file.source) === sourceKey)
    .map(({ id, file, born }) => ({ passage: withUse(id, file, usedBy(id)), born }))
    .sort(inPageOrder)
    .map(({ passage }) => passage);
});

const writeNew = Effect.fnUntraced(function* (store: Store, vault: string, file: PassageFile) {
  yield* store.fs.makeDirectory(folderOf(store, vault), { recursive: true });
  const id = yield* freeId(store, vault, file);
  yield* writeFileAtomic(store.fs, fileOf(store, vault, id), renderPassageFile(file));
  return id;
});

const createIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Passages.create")(
    function* ({ source: asked, page, words, yourWords }: CreateBookPassage) {
      const source = yield* shelf.sources.get(asked);
      const vault = yield* shelf.vaultFolder;
      const file: PassageFile = {
        source: source.id,
        page,
        words,
        yourWords,
        created: localDay(yield* Clock.currentTimeMillis),
      };
      const id = yield* writeNew(shelf, vault, file).pipe(Effect.mapError(storageError));
      return withUse(id, file, []);
    },
    (effect) => writing.withPermit(effect),
  );

const refreshCiting = Effect.fnUntraced(function* (
  { fs, path }: Store,
  vault: string,
  {
    id,
    cite,
    notes,
  }: { readonly id: string; readonly cite: string; readonly notes: ReadonlyArray<NoteLinks> },
) {
  for (const note of notes) {
    if (!note.links.has(linkKey(id))) continue;
    const refreshed = refreshFootnotes(note.markdown, id, cite);
    if (refreshed !== note.markdown) {
      yield* writeFileAtomic(fs, path.join(vault, `${note.id}${MARKDOWN}`), refreshed);
    }
  }
});

const updateIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Passages.update")(
    function* ({ id, page, words, yourWords }: UpdateBookPassage) {
      const vault = yield* shelf.vaultFolder;
      const found = yield* read(shelf, vault, id);
      const file: PassageFile = { ...found.file, page, words, yourWords };
      const cite = passageCite({ id, page, words }, yield* shelf.language);
      yield* Effect.gen(function* () {
        yield* writeFileAtomic(shelf.fs, fileOf(shelf, vault, id), renderPassageFile(file));
        yield* refreshCiting(shelf, vault, { id, cite, notes: found.notes });
      }).pipe(Effect.mapError(storageError));
      return { ...found.passage, page, words, yourWords };
    },
    (effect) => writing.withPermit(effect),
  );

const removeIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Passages.remove")(
    function* (id: string) {
      const vault = yield* shelf.vaultFolder;
      const { passage } = yield* read(shelf, vault, id);
      if (passage.usedBy.length > 0) {
        return yield* new BookPassageInUse({ id, notes: passage.usedBy });
      }
      return yield* shelf.fs.remove(fileOf(shelf, vault, id)).pipe(Effect.mapError(storageError));
    },
    (effect) => writing.withPermit(effect),
  );

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const settings = yield* Settings.Settings;
  const sources = yield* Sources.Sources;
  const writing = yield* Semaphore.make(1);

  const vaultFolder = settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null ? Effect.fail(new VaultFolderNotSet()) : Effect.succeed(vaultFolder),
    ),
  );
  const language = settings.get.pipe(Effect.map(({ settings }) => settings.language ?? "en"));
  const shelf: Shelf = { fs, path, sources, vaultFolder, language };

  return Passages.of({
    list: (asked) => list(shelf, asked),
    get: Effect.fn("Passages.get")(function* (id) {
      return (yield* read(shelf, yield* vaultFolder, id)).passage;
    }),
    create: createIn(shelf, writing),
    update: updateIn(shelf, writing),
    remove: removeIn(shelf, writing),
  });
});

export const layer = Layer.effect(Passages, make);
