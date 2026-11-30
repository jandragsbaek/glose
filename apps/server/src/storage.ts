import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";

interface AtomicWrite {
  readonly file: string;
  readonly content: string;
  readonly options?: { readonly mode?: number };
}

const writeAtomic = Effect.fn("writeFileAtomic")(function* (
  fs: FileSystem.FileSystem,
  write: AtomicWrite,
) {
  const temporary = `${write.file}.glose-tmp`;
  yield* fs.writeFileString(temporary, write.content, write.options);
  yield* fs.rename(temporary, write.file);
});

export const writeFileAtomic = (fs: FileSystem.FileSystem, file: string, content: string) =>
  writeAtomic(fs, { file, content });

export const writePrivateFileAtomic = (fs: FileSystem.FileSystem, file: string, content: string) =>
  writeAtomic(fs, { file, content, options: { mode: 0o600 } });
