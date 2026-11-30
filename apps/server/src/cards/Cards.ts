import {
  type Card,
  CardNotFound,
  CARDS_FOLDER,
  type CardText,
  VaultFolderNotSet,
  StorageError,
  isFileName,
  sameFileName,
  toFileName,
  localDay,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as NodeCrypto from "node:crypto";

import * as Settings from "../settings/Settings.ts";
import { writeFileAtomic } from "../storage.ts";
import { type CardFileContent, editCardFile, parseCardFile, renderCardFile } from "./cardFile.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class Cards extends Context.Service<
  Cards,
  {
    readonly list: Effect.Effect<ReadonlyArray<Card>, VaultError>;
    readonly create: (
      input: CardText & { readonly from: string | null; readonly ai: boolean },
    ) => Effect.Effect<Card, VaultError>;
    readonly update: (
      input: CardText & { readonly file: string },
    ) => Effect.Effect<Card, CardNotFound | VaultError>;
    readonly clearAiMark: (file: string) => Effect.Effect<Card, CardNotFound | VaultError>;
    readonly ensureId: (file: string) => Effect.Effect<Card, CardNotFound | VaultError>;
    readonly remove: (file: string) => Effect.Effect<void, CardNotFound | VaultError>;
  }
>()("glose/cards/Cards") {}

const MARKDOWN = ".md";
const NAME_ROOM = 112;

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const newId = () => `c-${NodeCrypto.randomBytes(4).toString("hex")}`;

interface Indexed {
  readonly stamp: string;
  readonly card: Card | null;
}

const toCard = (file: string, content: CardFileContent): Card => ({ file, ...content });

interface CardIndex {
  readonly folder: string;
  readonly files: Map<string, Indexed>;
}

interface Keeper {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly settings: Settings.Settings["Service"];
  index: CardIndex;
}

type CardList = Cards["Service"]["list"];

const cardsFolderOf = ({ settings, path }: Keeper) =>
  settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null
        ? Effect.fail(new VaultFolderNotSet())
        : Effect.succeed(path.join(vaultFolder, CARDS_FOLDER)),
    ),
  );

const fileOf = ({ path }: Keeper, folder: string, file: string) =>
  path.join(folder, `${file}${MARKDOWN}`);

const stampOf = (info: FileSystem.File.Info) =>
  `${Option.getOrElse(info.mtime, () => new Date(0)).getTime()}:${info.size}`;

const readCard = Effect.fn("Cards.readCard")(function* (
  keeper: Keeper,
  folder: string,
  file: string,
) {
  const markdown = yield* keeper.fs.readFileString(fileOf(keeper, folder, file));
  return Option.getOrNull(Option.map(parseCardFile(markdown), (card) => toCard(file, card)));
});

const refreshCard = Effect.fn("Cards.refreshCard")(function* (
  keeper: Keeper,
  { folder, files }: CardIndex,
  name: string,
) {
  const stamp = stampOf(yield* keeper.fs.stat(fileOf(keeper, folder, name)));
  if (files.get(name)?.stamp === stamp) return;
  files.set(name, { stamp, card: yield* readCard(keeper, folder, name) });
});

const freeName = (question: string, id: string, taken: ReadonlyArray<string>) => {
  const named = toFileName(question).slice(0, NAME_ROOM).trimEnd();
  const base = named === "" ? id : named;
  const free = (name: string) => !taken.some((entry) => sameFileName(entry, `${name}${MARKDOWN}`));
  if (free(base)) return base;
  for (let n = 2; ; n += 1) if (free(`${base} ${n}`)) return `${base} ${n}`;
};

const write = Effect.fn("Cards.write")(function* (
  keeper: Keeper,
  { folder, file, text }: { readonly folder: string; readonly file: string; readonly text: string },
) {
  yield* writeFileAtomic(keeper.fs, fileOf(keeper, folder, file), text).pipe(
    Effect.mapError(storageError),
  );
  const card = yield* readCard(keeper, folder, file).pipe(Effect.mapError(storageError));
  if (card === null) return yield* Effect.die(`Card ${file} did not read back.`);
  return card;
});

const existing = Effect.fn("Cards.existing")(function* (keeper: Keeper, file: string) {
  const folder = yield* cardsFolderOf(keeper);
  const notFound = new CardNotFound({ file });
  if (!isFileName(file)) return yield* notFound;
  const target = fileOf(keeper, folder, file);
  if (!(yield* keeper.fs.exists(target).pipe(Effect.mapError(storageError)))) {
    return yield* notFound;
  }
  const markdown = yield* keeper.fs.readFileString(target).pipe(Effect.mapError(storageError));
  return { folder, markdown, notFound };
});

const editIn = (keeper: Keeper, list: CardList, writing: Semaphore.Semaphore) =>
  Effect.fn("Cards.edit")(
    function* (file: string, change: { readonly text?: CardText; readonly clearAiMark?: boolean }) {
      const { folder, markdown, notFound } = yield* existing(keeper, file);
      const card = Option.getOrNull(parseCardFile(markdown));
      if (card === null) return yield* notFound;
      const ids = card.id === null ? new Set((yield* list).map((other) => other.id)) : null;
      let id = card.id ?? newId();
      while (ids?.has(id) === true) id = newId();
      const today = localDay(yield* Clock.currentTimeMillis);
      const edited = editCardFile(markdown, {
        ...change,
        today,
        ...(card.id === null ? { id } : {}),
      });
      if (Option.isNone(edited)) return yield* notFound;
      return yield* write(keeper, { folder, file, text: edited.value });
    },
    (effect) => writing.withPermit(effect),
  );

const createIn = (keeper: Keeper, list: CardList, writing: Semaphore.Semaphore) =>
  Effect.fn("Cards.create")(
    function* ({ from, question, answer, ai }: Parameters<Cards["Service"]["create"]>[0]) {
      const folder = yield* cardsFolderOf(keeper);
      const cards = yield* list;
      const ids = new Set(cards.map((card) => card.id));
      let id = newId();
      while (ids.has(id)) id = newId();
      yield* keeper.fs
        .makeDirectory(folder, { recursive: true })
        .pipe(Effect.mapError(storageError));
      const taken = yield* keeper.fs.readDirectory(folder).pipe(Effect.mapError(storageError));
      const file = freeName(question, id, taken);
      const today = localDay(yield* Clock.currentTimeMillis);
      const text = renderCardFile({ id, from, question, answer, ai }, today);
      return yield* write(keeper, { folder, file, text });
    },
    (effect) => writing.withPermit(effect),
  );

export const make = Effect.gen(function* () {
  const keeper: Keeper = {
    fs: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
    settings: yield* Settings.Settings,
    index: { folder: "", files: new Map() },
  };
  const { fs } = keeper;
  const reading = yield* Semaphore.make(1);
  const writing = yield* Semaphore.make(1);

  const list = Effect.gen(function* () {
    const folder = yield* cardsFolderOf(keeper);
    if (keeper.index.folder !== folder) keeper.index = { folder, files: new Map() };
    const index = keeper.index;
    const files = index.files;
    if (!(yield* fs.exists(folder))) {
      files.clear();
      return [];
    }
    const names = (yield* fs.readDirectory(folder))
      .filter((entry) => entry.endsWith(MARKDOWN) && !entry.startsWith("."))
      .map((entry) => entry.slice(0, -MARKDOWN.length));
    const present = new Set(names);
    for (const name of files.keys()) if (!present.has(name)) files.delete(name);
    yield* Effect.forEach(names, (name) => refreshCard(keeper, index, name), {
      concurrency: 16,
      discard: true,
    });
    return names
      .sort((a, b) => a.localeCompare(b, "en"))
      .flatMap((name) => {
        const card = files.get(name)?.card;
        return card === null || card === undefined ? [] : [card];
      });
  }).pipe(
    Effect.mapError(storageError),
    (effect) => reading.withPermit(effect),
    Effect.withSpan("Cards.list"),
  );

  const edit = editIn(keeper, list, writing);

  return Cards.of({
    list,

    create: createIn(keeper, list, writing),

    update: ({ file, question, answer }) => edit(file, { text: { question, answer } }),

    clearAiMark: (file) => edit(file, { clearAiMark: true }),

    ensureId: Effect.fn("Cards.ensureId")(function* (file: string) {
      const card = (yield* list).find((other) => other.file === file);
      if (card === undefined) return yield* new CardNotFound({ file });
      return card.id === null ? yield* edit(file, {}) : card;
    }),

    remove: Effect.fn("Cards.remove")(
      function* (file: string) {
        const { folder } = yield* existing(keeper, file);
        yield* fs.remove(fileOf(keeper, folder, file)).pipe(Effect.mapError(storageError));
      },
      (effect) => writing.withPermit(effect),
    ),
  });
});

export const layer = Layer.effect(Cards, make);
