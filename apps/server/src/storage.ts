import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";

interface AtomicWrite {
  readonly file: string;
  readonly content: string | Uint8Array;
  readonly options?: { readonly mode?: number };
}

const writeAtomic = Effect.fn("writeFileAtomic")(function* (
  fs: FileSystem.FileSystem,
  write: AtomicWrite,
) {
  const temporary = `${write.file}.glose-tmp`;
  yield* typeof write.content === "string"
    ? fs.writeFileString(temporary, write.content, write.options)
    : fs.writeFile(temporary, write.content, write.options);
  yield* fs.rename(temporary, write.file);
});

export const writeFileAtomic = (fs: FileSystem.FileSystem, file: string, content: string) =>
  writeAtomic(fs, { file, content });

export const writePrivateFileAtomic = (fs: FileSystem.FileSystem, file: string, content: string) =>
  writeAtomic(fs, { file, content, options: { mode: 0o600 } });

export const writePrivateBytesAtomic = (
  fs: FileSystem.FileSystem,
  file: string,
  content: Uint8Array,
) => writeAtomic(fs, { file, content, options: { mode: 0o600 } });
