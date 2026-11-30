import {
  VaultFolderNotSet,
  linkKey,
  localDay,
  publicEntries,
  type Session,
  SessionNotFound,
  isFileName,
} from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { GLOSE_DIR } from "../vault/VaultFolder.ts";
import * as Sources from "../vault/Sources.ts";
import * as Settings from "../settings/Settings.ts";
import { writeFileAtomic } from "../storage.ts";
import type { Live } from "./liveSession.ts";
import * as ProbeRecord from "./probeRecord.ts";
import { decodeRecord, encodeRecord, type SessionRecord, storageError } from "./sessionRecord.ts";

export const SET_ASIDE_FOLDER = "set-aside";

export const SET_ASIDE_PROBES_FOLDER = "Set aside";

const asideProbeOf = (source: string, name: string): boolean => {
  if (!name.endsWith(".md")) return false;
  const rest = name.slice(0, -".md".length);
  return (
    linkKey(rest.slice(0, source.length)) === linkKey(source) &&
    /^ \d{4}-\d{2}-\d{2}(?: \d+)?$/u.test(rest.slice(source.length))
  );
};

interface StoreDeps {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly settings: Settings.Settings["Service"];
  readonly sources: Sources.Sources["Service"];
  readonly saving: Semaphore.Semaphore;
}

const vaultOf = (settings: Settings.Settings["Service"]) =>
  settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null ? Effect.fail(new VaultFolderNotSet()) : Effect.succeed(vaultFolder),
    ),
  );

const sessionsFolderOf = ({ settings, path }: StoreDeps) =>
  Effect.map(vaultOf(settings), (folder) => path.join(folder, GLOSE_DIR, "sessions"));

const probesFolderOf = ({ settings, path }: StoreDeps) =>
  Effect.map(vaultOf(settings), (folder) => path.join(folder, ProbeRecord.PROBES_FOLDER));

const fileOf = (path: Path.Path, folder: string, id: string) => path.join(folder, `${id}.json`);

const writeProbeRecord = Effect.fn("Sessions.writeProbeRecord")(
  function* ({ fs, path, settings, sources }: StoreDeps, view: Session) {
    const { vaultFolder, language } = (yield* settings.get).settings;
    if (vaultFolder === null) return;
    const source = yield* sources.get(view.subject);
    const folder = path.join(vaultFolder, ProbeRecord.PROBES_FOLDER);
    yield* fs.makeDirectory(folder, { recursive: true });
    yield* writeFileAtomic(
      fs,
      path.join(folder, `${source.id}.md`),
      ProbeRecord.renderRecord({
        source,
        entries: publicEntries(view.entries),
        created: view.created,
        language: language ?? "en",
      }),
    );
  },
  Effect.catch((error) => Effect.logWarning("The Probe record was not written", error)),
);

const save = Effect.fn("Sessions.save")(
  function* (deps: StoreDeps, session: Live) {
    const { fs, path } = deps;
    const view = yield* SubscriptionRef.get(session.view);
    const folder = yield* sessionsFolderOf(deps);
    const record: SessionRecord = {
      version: 2,
      id: view.id,
      kind: view.kind,
      subject: view.subject,
      model: view.model,
      created: view.created,
      entries: view.entries,
      items: session.items,
      decisions: session.decisions,
    };
    yield* fs.makeDirectory(folder, { recursive: true }).pipe(Effect.mapError(storageError));
    yield* encodeRecord(record).pipe(
      Effect.flatMap((json) => writeFileAtomic(fs, fileOf(path, folder, view.id), json)),
      Effect.mapError(storageError),
    );
    if (view.kind === "probe") yield* writeProbeRecord(deps, view);
  },
  (effect, { saving }) => saving.withPermit(effect),
);

const readFolder = Effect.fn("Sessions.readFolder")(function* (
  { fs, path }: StoreDeps,
  folder: string,
) {
  if (!(yield* fs.exists(folder).pipe(Effect.mapError(storageError)))) return [];
  const names = yield* fs.readDirectory(folder).pipe(Effect.mapError(storageError));
  const records = yield* Effect.forEach(
    names.filter((name) => name.endsWith(".json")),
    (name) =>
      fs.readFileString(path.join(folder, name)).pipe(Effect.flatMap(decodeRecord), Effect.option),
    { concurrency: 8 },
  );
  return records.flatMap((record) => Option.toArray(record));
});

const freeAsideName = Effect.fn("Sessions.freeAsideName")(function* (
  fs: FileSystem.FileSystem,
  folder: string,
  record: SessionRecord,
) {
  const source = record.subject;
  const day = localDay(record.created);
  const taken = new Set(
    (yield* fs.exists(folder)) ? (yield* fs.readDirectory(folder)).map(linkKey) : [],
  );
  let name = `${source} ${day}.md`;
  for (let n = 2; taken.has(linkKey(name)); n++) name = `${source} ${day} ${n}.md`;
  return name;
});

const setAside = Effect.fn("Sessions.setAside")(
  function* (deps: StoreDeps, record: SessionRecord) {
    const { fs, path } = deps;
    const folder = yield* sessionsFolderOf(deps);
    const aside = path.join(folder, SET_ASIDE_FOLDER);
    yield* Effect.gen(function* () {
      yield* fs.makeDirectory(aside, { recursive: true });
      yield* fs.rename(fileOf(path, folder, record.id), fileOf(path, aside, record.id));
      if (record.kind !== "probe") return;
      const probes = yield* probesFolderOf(deps);
      const kept = path.join(probes, `${record.subject}.md`);
      if (!(yield* fs.exists(kept))) return;
      const asideProbes = path.join(probes, SET_ASIDE_PROBES_FOLDER);
      yield* fs.makeDirectory(asideProbes, { recursive: true });
      const name = yield* freeAsideName(fs, asideProbes, record);
      yield* fs.rename(kept, path.join(asideProbes, name));
    }).pipe(Effect.mapError(storageError));
  },
  (effect, { saving }) => saving.withPermit(effect),
);

const forget = Effect.fn("Sessions.forget")(
  function* (deps: StoreDeps, source: string, ids: ReadonlyArray<string>) {
    const { fs, path } = deps;
    const folder = yield* sessionsFolderOf(deps);
    const probes = yield* probesFolderOf(deps);
    const asideProbes = path.join(probes, SET_ASIDE_PROBES_FOLDER);
    yield* Effect.gen(function* () {
      for (const id of ids) {
        yield* fs.remove(fileOf(path, folder, id), { force: true });
        yield* fs.remove(fileOf(path, path.join(folder, SET_ASIDE_FOLDER), id), { force: true });
      }
      yield* fs.remove(path.join(probes, `${source}.md`), { force: true });
      if (!(yield* fs.exists(asideProbes))) return;
      for (const name of yield* fs.readDirectory(asideProbes)) {
        if (asideProbeOf(source, name)) yield* fs.remove(path.join(asideProbes, name));
      }
    }).pipe(Effect.mapError(storageError));
  },
  (effect, { saving }) => saving.withPermit(effect),
);

const readRecord = Effect.fn("Sessions.readRecord")(function* (deps: StoreDeps, id: string) {
  const notFound = new SessionNotFound({ id });
  if (!isFileName(id)) return yield* notFound;
  const file = fileOf(deps.path, yield* sessionsFolderOf(deps), id);
  if (!(yield* deps.fs.exists(file).pipe(Effect.mapError(storageError)))) return yield* notFound;
  return yield* deps.fs
    .readFileString(file)
    .pipe(Effect.flatMap(decodeRecord), Effect.mapError(storageError));
});

export const make = Effect.gen(function* () {
  const deps: StoreDeps = {
    fs: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
    settings: yield* Settings.Settings,
    sources: yield* Sources.Sources,
    saving: yield* Semaphore.make(1),
  };
  const sessionsFolder = sessionsFolderOf(deps);
  return {
    save: (session: Live) => save(deps, session),
    readRecords: Effect.flatMap(sessionsFolder, (folder) => readFolder(deps, folder)),
    readRecord: (id: string) => readRecord(deps, id),
    readSetAside: Effect.flatMap(sessionsFolder, (folder) =>
      readFolder(deps, deps.path.join(folder, SET_ASIDE_FOLDER)),
    ),
    setAside: (record: SessionRecord) => setAside(deps, record),
    forget: (source: string, ids: ReadonlyArray<string>) => forget(deps, source, ids),
  };
});

export type SessionStore = Effect.Success<typeof make>;
