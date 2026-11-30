import {
  READING_LISTS_FOLDER,
  CARDS_FOLDER,
  type CreatePerson,
  personFileTitle,
  type GraphNode,
  type Growth,
  isPropertyKey,
  localDay,
  NOTE_FIELDS,
  PropertyRefused,
  type SetProperty,
  VaultFolderNotSet,
  NoteNameTaken,
  NoteNotFound,
  type SaveNote,
  StorageError,
  fileNameKey,
  isFileName,
  linkKey,
  sameFileName,
  toFileName,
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
import { propertiesOf } from "./frontmatter.ts";
import { buildGraphView } from "./graphView.ts";
import {
  editNoteFile,
  type NoteFileContent,
  pageValue,
  renderNoteFile,
  renderPersonFile,
  setNoteFields,
} from "./noteFile.ts";
import { relinkWikilinks } from "./relink.ts";
import { FRONTMATTER, isObject, parseSourceFile, parseYaml, SOURCE_FIELDS } from "./sourceFile.ts";

export class Notes extends Context.Service<
  Notes,
  {
    readonly create: (
      input: NoteFileContent & { readonly title: string },
    ) => Effect.Effect<string, NoteNameTaken | VaultFolderNotSet | StorageError>;
    readonly createPerson: (
      person: CreatePerson,
    ) => Effect.Effect<string, NoteNameTaken | VaultFolderNotSet | StorageError>;
    readonly checkName: (
      title: string,
    ) => Effect.Effect<string, NoteNameTaken | VaultFolderNotSet | StorageError>;
    readonly save: (
      input: SaveNote,
    ) => Effect.Effect<string, NoteNotFound | NoteNameTaken | VaultFolderNotSet | StorageError>;
    readonly grow: (
      id: string,
      growth: Growth,
    ) => Effect.Effect<string, NoteNotFound | VaultFolderNotSet | StorageError>;
    readonly tend: (
      id: string,
    ) => Effect.Effect<string, NoteNotFound | VaultFolderNotSet | StorageError>;
    readonly setProperty: (
      input: SetProperty,
    ) => Effect.Effect<string, NoteNotFound | PropertyRefused | VaultFolderNotSet | StorageError>;
    readonly named: (
      names: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<NamedNode>, VaultFolderNotSet | StorageError>;
  }
>()("glose/vault/Notes") {}

export type NamedNode = Pick<GraphNode, "id" | "kind" | "body">;

const MARKDOWN = ".md";

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const today = Effect.map(Clock.currentTimeMillis, localDay);

const field = (values: unknown, key: string): unknown =>
  isObject(values) ? values[key] : undefined;

const sigmaFolded = (key: string) => key.replaceAll("ς", "σ");

const frontmatterValues = (markdown: string): unknown => {
  const match = FRONTMATTER.exec(markdown);
  return match === null ? undefined : parseYaml(match[1] ?? "");
};

interface Shelf {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly settings: Settings.Settings["Service"];
}

interface Relink {
  readonly from: string;
  readonly to: string;
}

const relinkFile = Effect.fnUntraced(function* ({ fs }: Shelf, file: string, { from, to }: Relink) {
  const markdown = yield* fs.readFileString(file);
  const name = sigmaFolded(linkKey(from));
  if (!markdown.includes("[[") || !sigmaFolded(linkKey(markdown)).includes(name)) return;
  const relinked = relinkWikilinks(markdown, from, to);
  if (relinked !== markdown) yield* writeFileAtomic(fs, file, relinked);
});

const relinkFolder = Effect.fn("Notes.relinkFolder")(function* (
  shelf: Shelf,
  folder: string,
  relink: Relink,
) {
  const entries = yield* shelf.fs.readDirectory(folder);
  const files = entries.filter((entry) => entry.endsWith(MARKDOWN) && !entry.startsWith("."));
  yield* Effect.forEach(
    files,
    (entry) => relinkFile(shelf, shelf.path.join(folder, entry), relink),
    { concurrency: 16 },
  );
});

const checkName = Effect.fn("Notes.checkName")(function* ({ fs, settings }: Shelf, title: string) {
  const { vaultFolder } = (yield* settings.get).settings;
  if (vaultFolder === null) return yield* new VaultFolderNotSet();
  const name = toFileName(title);
  if (name === "") return yield* new NoteNameTaken({ fileName: title });
  const taken = yield* fs.readDirectory(vaultFolder).pipe(Effect.mapError(storageError));
  const wanted = fileNameKey(`${name}${MARKDOWN}`);
  if (taken.some((entry) => fileNameKey(entry) === wanted)) {
    return yield* new NoteNameTaken({ fileName: name });
  }
  return name;
});

const vaultFile = Effect.fn("Notes.vaultFile")(function* (
  { fs, path, settings }: Shelf,
  id: string,
) {
  const { vaultFolder } = (yield* settings.get).settings;
  if (vaultFolder === null) return yield* new VaultFolderNotSet();
  if (!isFileName(id)) return yield* new NoteNotFound({ id });
  const file = path.join(vaultFolder, `${id}${MARKDOWN}`);
  if (!(yield* fs.exists(file).pipe(Effect.mapError(storageError)))) {
    return yield* new NoteNotFound({ id });
  }
  const markdown = yield* fs.readFileString(file).pipe(Effect.mapError(storageError));
  return { file, markdown, isSource: Option.isSome(parseSourceFile(markdown)) };
});

const noteFile = Effect.fn("Notes.noteFile")(function* (shelf: Shelf, id: string) {
  const { file, markdown, isSource } = yield* vaultFile(shelf, id);
  if (isSource) return yield* new NoteNotFound({ id });
  return { file, markdown };
});

interface FieldsChange {
  readonly id: string;
  readonly file: string;
  readonly markdown: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

const writeFields = Effect.fn("Notes.writeFields")(function* (
  { fs }: Shelf,
  { id, file, markdown, fields }: FieldsChange,
) {
  const edited = setNoteFields(markdown, fields);
  if (edited === null) {
    return yield* new StorageError({
      detail: `The frontmatter of ${id}${MARKDOWN} is not YAML.`,
    });
  }
  yield* writeFileAtomic(fs, file, edited).pipe(Effect.mapError(storageError));
  return id;
});

const setFieldsIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Notes.setFields")(
    function* (id: string, fields: Readonly<Record<string, string>>) {
      const { file, markdown } = yield* noteFile(shelf, id);
      return yield* writeFields(shelf, { id, file, markdown, fields });
    },
    (effect) => writing.withPermit(effect),
  );

const setPropertyIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Notes.setProperty")(
    function* ({ id, key, value }: SetProperty) {
      const { file, markdown, isSource } = yield* vaultFile(shelf, id);
      const owned = isSource ? SOURCE_FIELDS : NOTE_FIELDS;
      if (!isPropertyKey(key) || owned.has(key)) return yield* new PropertyRefused({ key });
      const current = propertiesOf(frontmatterValues(markdown), owned).find(
        (property) => property.key === key,
      );
      if (current?.kind === "other") return yield* new PropertyRefused({ key });
      const written =
        !isSource && key === "page" && typeof value === "string" ? pageValue(value) : value;
      return yield* writeFields(shelf, { id, file, markdown, fields: { [key]: written } });
    },
    (effect) => writing.withPermit(effect),
  );

const named = Effect.fn("Notes.named")(function* (
  { fs, path, settings }: Shelf,
  names: ReadonlyArray<string>,
) {
  const wanted = new Set(names.map(linkKey));
  if (wanted.size === 0) return [];
  const { vaultFolder } = (yield* settings.get).settings;
  if (vaultFolder === null) return yield* new VaultFolderNotSet();
  const entries = yield* fs.readDirectory(vaultFolder).pipe(Effect.mapError(storageError));
  const found = entries.filter(
    (entry) =>
      entry.endsWith(MARKDOWN) &&
      !entry.startsWith(".") &&
      wanted.has(linkKey(entry.slice(0, -MARKDOWN.length))),
  );
  const files = yield* Effect.forEach(
    found,
    (entry) =>
      fs
        .readFileString(path.join(vaultFolder, entry))
        .pipe(Effect.map((markdown) => ({ name: entry.slice(0, -MARKDOWN.length), markdown }))),
    { concurrency: 16 },
  ).pipe(Effect.mapError(storageError));
  return buildGraphView(files).nodes.map(({ id, kind, body }): NamedNode => ({ id, kind, body }));
});

const createIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Notes.create")(
    function* ({ title, ...content }: NoteFileContent & { readonly title: string }) {
      const { vaultFolder } = (yield* shelf.settings.get).settings;
      if (vaultFolder === null) return yield* new VaultFolderNotSet();
      const name = yield* checkName(shelf, title);
      yield* writeFileAtomic(
        shelf.fs,
        shelf.path.join(vaultFolder, `${name}${MARKDOWN}`),
        renderNoteFile(content, yield* today),
      ).pipe(Effect.mapError(storageError));
      return name;
    },
    (effect) => writing.withPermit(effect),
  );

const createPersonIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Notes.createPerson")(
    function* (person: CreatePerson) {
      const { vaultFolder } = (yield* shelf.settings.get).settings;
      if (vaultFolder === null) return yield* new VaultFolderNotSet();
      if (person.family.trim() === "") return yield* new NoteNameTaken({ fileName: "" });
      const name = yield* checkName(shelf, personFileTitle(person));
      yield* writeFileAtomic(
        shelf.fs,
        shelf.path.join(vaultFolder, `${name}${MARKDOWN}`),
        renderPersonFile(person, yield* today),
      ).pipe(Effect.mapError(storageError));
      return name;
    },
    (effect) => writing.withPermit(effect),
  );

interface Rename {
  readonly vaultFolder: string;
  readonly file: string;
  readonly id: string;
  readonly name: string;
}

const nameTakenByOther = Effect.fnUntraced(function* (
  { fs }: Shelf,
  { vaultFolder, id, name }: Omit<Rename, "file">,
) {
  if (sameFileName(`${name}${MARKDOWN}`, `${id}${MARKDOWN}`)) return false;
  const entries = yield* fs.readDirectory(vaultFolder).pipe(Effect.mapError(storageError));
  const wanted = fileNameKey(`${name}${MARKDOWN}`);
  return entries.some((entry) => fileNameKey(entry) === wanted);
});

const renameAndRelink = Effect.fnUntraced(function* (
  shelf: Shelf,
  { vaultFolder, file, id, name }: Rename,
) {
  const { fs, path } = shelf;
  yield* fs
    .rename(file, path.join(vaultFolder, `${name}${MARKDOWN}`))
    .pipe(Effect.mapError(storageError));
  const folders = [vaultFolder];
  for (const folder of [CARDS_FOLDER, READING_LISTS_FOLDER]) {
    const inside = path.join(vaultFolder, folder);
    if (yield* fs.exists(inside).pipe(Effect.mapError(storageError))) folders.push(inside);
  }
  yield* Effect.forEach(folders, (folder) =>
    relinkFolder(shelf, folder, { from: id, to: name }).pipe(Effect.mapError(storageError)),
  );
});

const saveIn = (shelf: Shelf, writing: Semaphore.Semaphore) =>
  Effect.fn("Notes.save")(
    function* ({ id, title, aiTitle, page, body, aiNote }: SaveNote) {
      const { vaultFolder } = (yield* shelf.settings.get).settings;
      if (vaultFolder === null) return yield* new VaultFolderNotSet();
      const { file, markdown } = yield* noteFile(shelf, id);

      const name = toFileName(title);
      if (name === "") return yield* new NoteNameTaken({ fileName: title });
      if (yield* nameTakenByOther(shelf, { vaultFolder, id, name })) {
        return yield* new NoteNameTaken({ fileName: name });
      }

      const person = field(frontmatterValues(markdown), "glose") === "person";
      const edited = editNoteFile(markdown, {
        page,
        keepPage: person,
        body,
        aiTitle,
        aiNote,
        today: yield* today,
      });
      if (edited === null) {
        return yield* new StorageError({
          detail: `The frontmatter of ${id}${MARKDOWN} is not YAML.`,
        });
      }
      yield* writeFileAtomic(shelf.fs, file, edited).pipe(Effect.mapError(storageError));
      if (name === id) return id;
      yield* renameAndRelink(shelf, { vaultFolder, file, id, name });
      return name;
    },
    (effect) => writing.withPermit(effect),
  );

export const make = Effect.gen(function* () {
  const shelf: Shelf = {
    fs: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
    settings: yield* Settings.Settings,
  };
  const writing = yield* Semaphore.make(1);
  const setFields = setFieldsIn(shelf, writing);

  return Notes.of({
    checkName: (title) => checkName(shelf, title),
    named: (names) => named(shelf, names),
    grow: (id, growth) => setFields(id, { growth }),
    tend: (id) => Effect.flatMap(today, (day) => setFields(id, { tended: day })),
    setProperty: setPropertyIn(shelf, writing),
    create: createIn(shelf, writing),
    createPerson: createPersonIn(shelf, writing),
    save: saveIn(shelf, writing),
  });
});

export const layer = Layer.effect(Notes, make);
