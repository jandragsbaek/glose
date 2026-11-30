import {
  markPassage,
  parseArticle,
  PassageRefused,
  type PassageEdit,
  removePassage,
  setPassageWords,
  type Source,
  type SourceNotFound,
  StorageError,
  type VaultFolderNotSet,
} from "@glose/contracts";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Semaphore from "effect/Semaphore";

import { writeFileAtomic } from "../storage.ts";

export interface Marked {
  readonly markdown: string;
  readonly passage: string | null;
}

interface Seen {
  readonly passage: string;
  readonly text: string | undefined;
  readonly at: number | undefined;
}

const NOT_FOUND: PassageEdit = { _tag: "Refused", reason: "not-found" };

const stillThere = (markdown: string, { passage, text, at }: Seen) =>
  text === undefined ||
  parseArticle(markdown).passages.some(
    (other) => other.id === passage && other.text === text && (at === undefined || other.at === at),
  );

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

interface ArticleShelf {
  readonly fs: FileSystem.FileSystem;
  readonly vaultFolder: Effect.Effect<string, VaultFolderNotSet | StorageError>;
  readonly get: (
    id: string,
  ) => Effect.Effect<Source, SourceNotFound | VaultFolderNotSet | StorageError>;
  readonly articleOf: (folder: string, id: string) => string;
  readonly writing: Semaphore.Semaphore;
}

interface PassageAt {
  readonly id: string;
  readonly passage: string;
  readonly text?: string;
  readonly at?: number;
}

const articleTextIn = ({ fs, vaultFolder, get, articleOf }: ArticleShelf) =>
  Effect.fn("Sources.articleText")(function* (id: string) {
    const source = yield* get(id);
    const folder = yield* vaultFolder;
    if (!source.hasText) return yield* new PassageRefused({ reason: "no-text" });
    return yield* fs.readFileString(articleOf(folder, id)).pipe(Effect.mapError(storageError));
  });

const editArticleIn = (
  { fs, vaultFolder, articleOf, writing }: ArticleShelf,
  articleText: ReturnType<typeof articleTextIn>,
) =>
  Effect.fn("Sources.editArticle")(
    function* (id: string, edit: (markdown: string) => PassageEdit) {
      const markdown = yield* articleText(id);
      const folder = yield* vaultFolder;
      const result = edit(markdown);
      if (result._tag === "Refused") return yield* new PassageRefused({ reason: result.reason });
      if (result.markdown !== markdown) {
        yield* writeFileAtomic(fs, articleOf(folder, id), result.markdown).pipe(
          Effect.mapError(storageError),
        );
      }
      return { markdown: result.markdown, passage: result.passage };
    },
    (effect) => writing.withPermit(effect),
  );

export const sourceArticles = (shelf: ArticleShelf) => {
  const articleText = articleTextIn(shelf);
  const editArticle = editArticleIn(shelf, articleText);
  return {
    articleText,

    markPassage: ({
      id,
      paragraph,
      start,
      end,
    }: {
      readonly id: string;
      readonly paragraph: number;
      readonly start: number;
      readonly end: number;
    }) => editArticle(id, (markdown) => markPassage(markdown, { paragraph, start, end })),

    removePassage: ({ id, passage, text, at }: PassageAt) =>
      editArticle(id, (markdown) =>
        stillThere(markdown, { passage, text, at }) ? removePassage(markdown, passage) : NOT_FOUND,
      ),

    setPassageWords: ({ id, passage, words, text, at }: PassageAt & { readonly words: string }) =>
      editArticle(id, (markdown) =>
        stillThere(markdown, { passage, text, at })
          ? setPassageWords(markdown, passage, words)
          : NOT_FOUND,
      ),
  };
};
