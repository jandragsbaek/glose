import {
  type Card,
  CardNotFound,
  VaultFolderNotSet,
  type RecordedReview,
  type RecordReview,
  recallSettings,
  type ReviewQueue,
  StorageError,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as Cards from "../cards/Cards.ts";
import { writeFileAtomic } from "../storage.ts";
import * as VaultFolder from "../vault/VaultFolder.ts";
import * as Settings from "../settings/Settings.ts";
import {
  LOG_EXTENSION,
  logFileName,
  parseReviews,
  renderReview,
  REVIEWS_FOLDER,
  type Review,
} from "./reviewLog.ts";
import {
  applyReview,
  buildQueue,
  makeScheduler,
  type Replay,
  replayReviews,
  type Scheduler,
} from "./schedule.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class Recall extends Context.Service<
  Recall,
  {
    readonly queue: Effect.Effect<ReviewQueue, VaultError>;
    readonly review: (
      input: RecordReview,
    ) => Effect.Effect<RecordedReview, CardNotFound | VaultError>;
    readonly undo: (input: RecordedReview) => Effect.Effect<void, VaultError>;
  }
>()("glose/recall/Recall") {}

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

interface LogFile {
  readonly stamp: string;
  readonly reviews: ReadonlyArray<Review>;
}

interface Cache {
  readonly folder: string;
  readonly settingsKey: string;
  readonly scheduler: Scheduler;
  logKey: string;
  readonly replay: Replay;
}

interface Recaller {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly settings: Settings.Settings["Service"];
  readonly cards: Cards.Cards["Service"];
  readonly vaultFolders: ReturnType<typeof VaultFolder.make>;
  readonly logs: Map<string, LogFile>;
  cache: Cache | null;
}

const vaultFolderOf = ({ settings }: Recaller) =>
  settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder: folder } }) =>
      folder === null ? Effect.fail(new VaultFolderNotSet()) : Effect.succeed(folder),
    ),
  );

const reviewsFolder = ({ path }: Recaller, folder: string) =>
  path.join(folder, VaultFolder.GLOSE_DIR, ...REVIEWS_FOLDER);

const stampOf = (info: FileSystem.File.Info) =>
  `${Option.getOrElse(info.mtime, () => new Date(0)).getTime()}:${info.size}`;

const logFilesIn = Effect.fn("Recall.logFilesIn")(function* ({ fs, path }: Recaller, root: string) {
  const files: Array<string> = [];
  if (!(yield* fs.exists(root))) return files;
  for (const computer of yield* fs.readDirectory(root)) {
    if (computer.startsWith(".")) continue;
    const dir = path.join(root, computer);
    if ((yield* fs.stat(dir)).type !== "Directory") continue;
    for (const entry of yield* fs.readDirectory(dir)) {
      if (entry.endsWith(LOG_EXTENSION) && !entry.startsWith(".")) {
        files.push(path.join(dir, entry));
      }
    }
  }
  return files;
});

const refreshLog = Effect.fn("Recall.refreshLog")(function* ({ fs, logs }: Recaller, file: string) {
  const stamp = stampOf(yield* fs.stat(file));
  if (logs.get(file)?.stamp === stamp) return;
  logs.set(file, { stamp, reviews: parseReviews(yield* fs.readFileString(file)) });
});

const readLogs = Effect.fn("Recall.readLogs")(function* (recaller: Recaller, folder: string) {
  const { logs } = recaller;
  const files = yield* logFilesIn(recaller, reviewsFolder(recaller, folder));
  files.sort();
  const present = new Set(files);
  for (const file of logs.keys()) if (!present.has(file)) logs.delete(file);
  yield* Effect.forEach(files, (file) => refreshLog(recaller, file), {
    concurrency: 16,
    discard: true,
  });
  return files.map((file) => `${file}=${logs.get(file)?.stamp ?? ""}`).join("\n");
});

const current = Effect.fn("Recall.current")(function* (recaller: Recaller, folder: string) {
  const recall = recallSettings((yield* recaller.vaultFolders.settings(folder)).recall);
  const settingsKey = JSON.stringify(recall);
  const logKey = yield* readLogs(recaller, folder).pipe(Effect.mapError(storageError));
  const cache = recaller.cache;
  if (cache?.folder === folder && cache.settingsKey === settingsKey && cache.logKey === logKey) {
    return { cache, recall };
  }
  const scheduler =
    cache?.settingsKey === settingsKey
      ? cache.scheduler
      : yield* Effect.tryPromise({ try: () => makeScheduler(recall), catch: storageError });
  const reviews = [...recaller.logs.values()].flatMap((log) => log.reviews);
  const next: Cache = {
    folder,
    settingsKey,
    scheduler,
    logKey,
    replay: replayReviews(scheduler, reviews),
  };
  recaller.cache = next;
  return { cache: next, recall };
});

interface Appended {
  readonly dir: string;
  readonly log: string;
  readonly review: Review;
}

const appendReview = Effect.fn("Recall.appendReview")(function* (
  { fs }: Recaller,
  { dir, log, review }: Appended,
) {
  yield* fs.makeDirectory(dir, { recursive: true });
  const text = (yield* fs.exists(log)) ? yield* fs.readFileString(log) : "";
  const lead = text === "" || text.endsWith("\n") ? "" : "\n";
  yield* fs.writeFileString(log, `${lead}${renderReview(review)}`, { flag: "a" });
}, Effect.mapError(storageError));

const otherLogs = (key: string, log: string) =>
  key
    .split("\n")
    .filter((line) => !line.startsWith(`${log}=`))
    .join("\n");

const keepReplay = (
  recaller: Recaller,
  {
    before,
    log,
    logKey,
    review,
  }: Omit<Appended, "dir"> & { readonly before: Cache; readonly logKey: string },
) => {
  const last = recaller.logs.get(log)?.reviews.at(-1);
  if (
    recaller.cache === before &&
    otherLogs(before.logKey, log) === otherLogs(logKey, log) &&
    last?.card === review.card &&
    last.at === review.at &&
    applyReview(before.scheduler, before.replay, review)
  ) {
    before.logKey = logKey;
  }
};

const reviewIn = (recaller: Recaller, lock: Semaphore.Semaphore) =>
  Effect.fn("Recall.review")(
    function* ({ file, rating, answerMs }: RecordReview) {
      const folder = yield* vaultFolderOf(recaller);
      const card = yield* recaller.cards.ensureId(file);
      const id = card.id ?? (yield* Effect.die(`Card ${file} has no id after ensureId.`));
      const { cache: before } = yield* current(recaller, folder);
      const at = yield* Clock.currentTimeMillis;
      const review: Review = { card: id, at, rating, answerMs };
      const dir = recaller.path.join(
        reviewsFolder(recaller, folder),
        yield* recaller.settings.computerId,
      );
      const log = recaller.path.join(dir, logFileName(at));
      yield* appendReview(recaller, { dir, log, review });
      const logKey = yield* readLogs(recaller, folder).pipe(Effect.mapError(storageError));
      keepReplay(recaller, { before, log, logKey, review });
      return { card: id, at };
    },
    (effect) => lock.withPermit(effect),
  );

const undoIn = (recaller: Recaller, lock: Semaphore.Semaphore) =>
  Effect.fn("Recall.undo")(
    function* ({ card, at }: RecordedReview) {
      const { fs, path } = recaller;
      const folder = yield* vaultFolderOf(recaller);
      const log = path.join(
        reviewsFolder(recaller, folder),
        yield* recaller.settings.computerId,
        logFileName(at),
      );
      if (!(yield* fs.exists(log).pipe(Effect.mapError(storageError)))) return;
      const lines = (yield* fs.readFileString(log).pipe(Effect.mapError(storageError))).split("\n");
      const index = lines.findLastIndex((line) => {
        const review = parseReviews(line)[0];
        return review?.card === card && review.at === at;
      });
      if (index === -1) return;
      lines.splice(index, 1);
      yield* writeFileAtomic(fs, log, lines.join("\n")).pipe(Effect.mapError(storageError));
    },
    (effect) => lock.withPermit(effect),
  );

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const recaller: Recaller = {
    fs,
    path,
    settings: yield* Settings.Settings,
    cards: yield* Cards.Cards,
    vaultFolders: VaultFolder.make(fs, path),
    logs: new Map(),
    cache: null,
  };
  const lock = yield* Semaphore.make(1);
  return Recall.of({
    queue: Effect.gen(function* () {
      const folder = yield* vaultFolderOf(recaller);
      const { cache: replayed, recall } = yield* current(recaller, folder);
      const now = yield* Clock.currentTimeMillis;
      const queueFrom = (all: ReadonlyArray<Card>) =>
        buildQueue({
          scheduler: replayed.scheduler,
          replay: replayed.replay,
          settings: recall,
          cards: all,
          now,
        });
      const queue = queueFrom(yield* recaller.cards.list);
      if (queue.next === null || queue.next.card.id !== null) return queue;
      yield* recaller.cards
        .ensureId(queue.next.card.file)
        .pipe(Effect.catchTags({ CardNotFound: () => Effect.void }));
      return queueFrom(yield* recaller.cards.list);
    }).pipe((effect) => lock.withPermit(effect), Effect.withSpan("Recall.queue")),
    review: reviewIn(recaller, lock),
    undo: undoIn(recaller, lock),
  });
});

export const layer = Layer.effect(Recall, make);
