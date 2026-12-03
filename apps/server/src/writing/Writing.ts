import {
  type AskTryWords,
  VaultFolderNotSet,
  linkKey,
  type MarkPublished,
  POSTS_FOLDER,
  PublicationExists,
  PublicationNotReady,
  type PublicationRecord,
  PublishedElsewhere,
  type PublishOutcome,
  postFileName,
  renderBlogPost,
  resolveReferences,
  type SaveWritingProject,
  SiteFolderNotSet,
  SiteFolderUnavailable,
  StorageError,
  WRITING_FOLDER,
  type WritingProject,
  type WritingProjectFields,
  WritingProjectNameTaken,
  WritingProjectNotFound,
  WritingReview,
  WritingReviewUnavailable,
  isFileName,
  isPublishedElsewhere,
  sameFileName,
  toFileName,
  TryWords,
  TryWordsUnavailable,
  type WebsiteUnavailable,
  localDay,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as Redacted from "effect/Redacted";
import * as Semaphore from "effect/Semaphore";

import * as ChatGpt from "../chatgpt/ChatGpt.ts";
import { Responses } from "../chatgpt/Responses.ts";
import { askStructured } from "../chatgpt/structured.ts";
import * as Graph from "../vault/Graph.ts";
import * as Sources from "../vault/Sources.ts";
import * as Settings from "../settings/Settings.ts";
import { writeFileAtomic } from "../storage.ts";
import { writeKeepingFields } from "../vault/frontmatter.ts";
import * as Website from "../website/Website.ts";
import { tryWords } from "./writingTryWords.ts";
import {
  parseWritingFile,
  renderWritingFile,
  WRITING_FIELDS,
  type WritingFileContent,
} from "./writingFile.ts";
import {
  decodeReview,
  keptReview,
  REVIEW_INSTRUCTIONS,
  REVIEW_SCHEMA,
  reviewInput,
  reviewNotes,
} from "./writingReview.ts";

type VaultError = VaultFolderNotSet | StorageError;

export class Writing extends Context.Service<
  Writing,
  {
    readonly list: Effect.Effect<ReadonlyArray<WritingProject>, VaultError>;
    readonly get: (
      id: string,
    ) => Effect.Effect<WritingProject, WritingProjectNotFound | VaultError>;
    readonly create: (
      fields: WritingProjectFields,
    ) => Effect.Effect<WritingProject, WritingProjectNameTaken | VaultError>;
    readonly save: (
      input: SaveWritingProject,
    ) => Effect.Effect<
      WritingProject,
      WritingProjectNotFound | WritingProjectNameTaken | VaultError
    >;
    readonly publish: (input: {
      readonly id: string;
      readonly replace: boolean;
    }) => Effect.Effect<
      PublishOutcome,
      | WritingProjectNotFound
      | WebsiteUnavailable
      | SiteFolderNotSet
      | SiteFolderUnavailable
      | PublicationExists
      | PublicationNotReady
      | PublishedElsewhere
      | VaultError
    >;
    readonly markPublished: (
      input: MarkPublished,
    ) => Effect.Effect<
      PublicationRecord,
      WritingProjectNotFound | PublicationExists | PublicationNotReady | VaultError
    >;
    readonly clearPublished: (
      id: string,
    ) => Effect.Effect<WritingProject, WritingProjectNotFound | VaultError>;
    readonly review: (
      id: string,
    ) => Effect.Effect<
      WritingReview,
      WritingProjectNotFound | WritingReviewUnavailable | VaultError
    >;
    readonly tryWords: (input: AskTryWords) => Effect.Effect<TryWords, TryWordsUnavailable>;
  }
>()("glose/Writing") {}

const MARKDOWN = ".md";

const storageError = (cause: unknown) => new StorageError({ detail: String(cause) });

const writingFolderOf = (settings: Settings.Settings["Service"], path: Path.Path) =>
  settings.get.pipe(
    Effect.flatMap(({ settings: { vaultFolder } }) =>
      vaultFolder === null
        ? Effect.fail(new VaultFolderNotSet())
        : Effect.succeed(path.join(vaultFolder, WRITING_FOLDER)),
    ),
  );

const firstModel = (token: Redacted.Redacted, responses: Responses["Service"]) =>
  responses.models(token).pipe(
    Effect.mapError(() => "failed" as const),
    Effect.flatMap((models) => {
      const model = models[0]?.slug;
      return model === undefined
        ? Effect.fail("failed" as const)
        : Effect.succeed({ token, model });
    }),
  );

const aiAccessOf = (chatGpt: ChatGpt.ChatGpt["Service"], responses: Responses["Service"]) =>
  chatGpt.accessToken.pipe(
    Effect.mapError((error): "failed" | "off" =>
      error.reason === "unavailable" ? "failed" : "off",
    ),
    Effect.flatMap((token) => firstModel(token, responses)),
  );

interface WritingDeps {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly settings: Settings.Settings["Service"];
  readonly graph: Graph.Graph["Service"];
  readonly sources: Sources.Sources["Service"];
  readonly responses: Responses["Service"];
  readonly writingFolder: ReturnType<typeof writingFolderOf>;
  readonly aiAccess: ReturnType<typeof aiAccessOf>;
  readonly website: Website.Website["Service"];
  readonly writes: Semaphore.Semaphore;
}

interface ProjectWrite {
  readonly id: string;
  readonly content: WritingFileContent;
  readonly from?: string;
}

interface Naming {
  readonly title: string;
  readonly current: string | null;
}

const fileOf = ({ path }: WritingDeps, folder: string, id: string) =>
  path.join(folder, `${id}${MARKDOWN}`);

const read = Effect.fn("Writing.read")(function* (deps: WritingDeps, folder: string, id: string) {
  const file = fileOf(deps, folder, id);
  const markdown = yield* deps.fs.readFileString(file);
  const info = yield* deps.fs.stat(file);
  const modified = Option.getOrElse(info.mtime, () => new Date(0)).getTime();
  return parseWritingFile(markdown).pipe(
    Option.map((content): WritingProject => ({ id, ...content, modified })),
  );
});

const names = Effect.fn("Writing.names")(function* ({ fs }: WritingDeps, folder: string) {
  if (!(yield* fs.exists(folder))) return [];
  const entries = yield* fs.readDirectory(folder);
  return entries.filter((entry) => entry.endsWith(MARKDOWN) && !entry.startsWith("."));
});

const write = Effect.fn("Writing.write")(function* (
  deps: WritingDeps,
  folder: string,
  { id, content, from = id }: ProjectWrite,
) {
  yield* deps.fs.makeDirectory(folder, { recursive: true });
  yield* writeKeepingFields(deps.fs, {
    file: fileOf(deps, folder, id),
    rendered: renderWritingFile(content),
    owned: WRITING_FIELDS,
    created: true,
    from: fileOf(deps, folder, from),
  });
  const written = yield* read(deps, folder, id);
  if (Option.isNone(written)) {
    return yield* Effect.die(`Writing project ${id} did not read back.`);
  }
  return written.value;
});

const getIn = Effect.fn("Writing.getIn")(function* (deps: WritingDeps, folder: string, id: string) {
  const notFound = new WritingProjectNotFound({ id });
  if (!isFileName(id)) return yield* notFound;
  if (!(yield* deps.fs.exists(fileOf(deps, folder, id)).pipe(Effect.mapError(storageError)))) {
    return yield* notFound;
  }
  const project = yield* read(deps, folder, id).pipe(Effect.mapError(storageError));
  return yield* Option.match(project, {
    onNone: () => Effect.fail(notFound),
    onSome: Effect.succeed,
  });
});

const get = (deps: WritingDeps, id: string) =>
  deps.writingFolder.pipe(Effect.flatMap((folder) => getIn(deps, folder, id)));

const freeName = Effect.fn("Writing.freeName")(function* (
  deps: WritingDeps,
  folder: string,
  { title, current }: Naming,
) {
  const id = toFileName(title);
  const existing = yield* names(deps, folder).pipe(Effect.mapError(storageError));
  const taken = existing.some(
    (entry) =>
      sameFileName(entry, `${id}${MARKDOWN}`) &&
      (current === null || !sameFileName(entry, `${current}${MARKDOWN}`)),
  );
  if (id === "" || taken) {
    return yield* new WritingProjectNameTaken({ fileName: `${id}${MARKDOWN}` });
  }
  return id;
});

const resolve = Effect.fn("Writing.resolve")(function* (deps: WritingDeps, body: string) {
  const view = yield* deps.graph.read;
  const all = yield* deps.sources.list;
  return resolveReferences(body, view.nodes, all);
});

const list = Effect.fnUntraced(function* (deps: WritingDeps) {
  const folder = yield* deps.writingFolder;
  const entries = yield* names(deps, folder).pipe(Effect.mapError(storageError));
  const projects = yield* Effect.forEach(
    entries,
    (entry) => read(deps, folder, entry.slice(0, -MARKDOWN.length)),
    { concurrency: 8 },
  ).pipe(Effect.mapError(storageError));
  return projects
    .flatMap((project) => Option.toArray(project))
    .sort((a, b) => b.modified - a.modified);
});

const create = Effect.fn("Writing.create")(function* (
  deps: WritingDeps,
  fields: WritingProjectFields,
) {
  const folder = yield* deps.writingFolder;
  const id = yield* freeName(deps, folder, { title: fields.title, current: null });
  return yield* write(deps, folder, { id, content: { ...fields, published: null } }).pipe(
    Effect.mapError(storageError),
  );
});

const save = Effect.fn("Writing.save")(function* (
  deps: WritingDeps,
  { id, ...fields }: SaveWritingProject,
) {
  const project = yield* get(deps, id);
  const folder = yield* deps.writingFolder;
  const wanted = toFileName(fields.title);
  const next =
    wanted === "" || sameFileName(wanted, id)
      ? id
      : yield* freeName(deps, folder, { title: fields.title, current: id });
  const saved = yield* write(deps, folder, {
    id: next,
    content: { ...fields, published: project.published },
    from: id,
  }).pipe(Effect.mapError(storageError));
  if (next !== id) {
    yield* deps.fs.remove(fileOf(deps, folder, id)).pipe(Effect.mapError(storageError));
  }
  return saved;
});

type PublishInput = { readonly id: string; readonly replace: boolean };

const writeToFolder = Effect.fn("Writing.writeToFolder")(function* (
  deps: WritingDeps,
  project: WritingProject,
  { siteFolder, replace }: { readonly siteFolder: string; readonly replace: boolean },
) {
  const { fs, path } = deps;
  const source = path.join(siteFolder, POSTS_FOLDER[0]);
  const isFolder = yield* fs.stat(source).pipe(
    Effect.map((info) => info.type === "Directory"),
    Effect.orElseSucceed(() => false),
  );
  if (!isFolder) {
    const found = yield* fs.exists(siteFolder).pipe(Effect.orElseSucceed(() => false));
    return yield* new SiteFolderUnavailable({
      path: siteFolder,
      reason: found ? "not-bridgetown" : "not-found",
    });
  }
  const date = project.published?.date ?? localDay(yield* Clock.currentTimeMillis);
  const posts = path.join(siteFolder, ...POSTS_FOLDER);
  const file = path.join(posts, postFileName(date, project.title));
  if (!replace && (yield* fs.exists(file).pipe(Effect.mapError(storageError)))) {
    return yield* new PublicationExists({ file });
  }
  const references = yield* resolve(deps, project.body);
  const record: PublicationRecord = { date, file, url: project.published?.url ?? null };
  yield* Effect.gen(function* () {
    yield* fs.makeDirectory(posts, { recursive: true });
    yield* writeFileAtomic(fs, file, renderBlogPost(project, references, date));
  }).pipe(
    Effect.mapError(() => new SiteFolderUnavailable({ path: siteFolder, reason: "not-writable" })),
  );
  const folder = yield* deps.writingFolder;
  yield* write(deps, folder, { id: project.id, content: { ...project, published: record } }).pipe(
    Effect.mapError(storageError),
  );
  return { _tag: "Written", record } satisfies PublishOutcome;
});

interface Sent {
  readonly folder: string;
  readonly id: string;
  readonly record: PublicationRecord;
}

const recordOnline = (deps: WritingDeps, { folder, id, record }: Sent) =>
  deps.writes
    .withPermit(
      Effect.gen(function* () {
        const project = yield* read(deps, folder, id);
        if (Option.isNone(project)) return;
        yield* write(deps, folder, { id, content: { ...project.value, published: record } });
      }),
    )
    .pipe(Effect.catch((error) => Effect.logWarning("Publication not recorded", error)));

const sendToWebsite = Effect.fn("Writing.sendToWebsite")(function* (
  deps: WritingDeps,
  { folder, project, replace }: { folder: string; project: WritingProject; replace: boolean },
) {
  const date = project.published?.date ?? localDay(yield* Clock.currentTimeMillis);
  const references = yield* resolve(deps, project.body);
  yield* deps.website.send({
    id: project.id,
    title: project.title,
    date,
    markdown: renderBlogPost(project, references, date),
    replace,
    previous: project.published?.file ?? null,
    onOnline: (record) => recordOnline(deps, { folder, id: project.id, record }),
  });
  return { _tag: "Sent" } satisfies PublishOutcome;
});

const publish = Effect.fn("Writing.publish")(function* (
  deps: WritingDeps,
  { id, replace }: PublishInput,
) {
  const folder = yield* deps.writingFolder;
  const project = yield* getIn(deps, folder, id);
  if (project.type !== "blog-post") {
    return yield* new PublicationNotReady({ type: project.type });
  }
  if (isPublishedElsewhere(project.published)) {
    return yield* new PublishedElsewhere();
  }
  const { siteFolder, siteGitHub } = (yield* deps.settings.get).settings;
  if (siteGitHub !== undefined && siteGitHub !== null) {
    return yield* sendToWebsite(deps, { folder, project, replace });
  }
  if (siteFolder === undefined || siteFolder === null) return yield* new SiteFolderNotSet();
  return yield* writeToFolder(deps, project, { siteFolder, replace });
});

const markPublished = Effect.fn("Writing.markPublished")(function* (
  deps: WritingDeps,
  { id, date, url }: MarkPublished,
) {
  const project = yield* get(deps, id);
  if (project.type !== "blog-post") {
    return yield* new PublicationNotReady({ type: project.type });
  }
  if (project.published?.file != null) {
    return yield* new PublicationExists({ file: project.published.file });
  }
  const record: PublicationRecord = { date, file: null, url };
  const folder = yield* deps.writingFolder;
  yield* write(deps, folder, { id, content: { ...project, published: record } }).pipe(
    Effect.mapError(storageError),
  );
  return record;
});

const clearPublished = Effect.fn("Writing.clearPublished")(function* (
  deps: WritingDeps,
  id: string,
) {
  const project = yield* get(deps, id);
  if (!isPublishedElsewhere(project.published)) return project;
  const folder = yield* deps.writingFolder;
  return yield* write(deps, folder, { id, content: { ...project, published: null } }).pipe(
    Effect.mapError(storageError),
  );
});

const review = Effect.fn("Writing.review")(function* (deps: WritingDeps, id: string) {
  const project = yield* get(deps, id);
  const view = yield* deps.graph.read;
  const references = resolveReferences(project.body, view.nodes, yield* deps.sources.list);
  const cited = new Set(
    references.flatMap((reference) =>
      reference.noteId === null ? [] : [linkKey(reference.noteId)],
    ),
  );
  const notes = reviewNotes(view.nodes, references);
  const { token, model } = yield* deps.aiAccess.pipe(
    Effect.mapError((reason) => new WritingReviewUnavailable({ reason })),
  );
  const failed = () => new WritingReviewUnavailable({ reason: "failed" });
  const answer = yield* askStructured(deps.responses, {
    token,
    model,
    instructions: REVIEW_INSTRUCTIONS,
    input: reviewInput(project, notes),
    name: "writing_review",
    schema: REVIEW_SCHEMA,
    decode: decodeReview,
  }).pipe(
    Effect.tapError((error) => Effect.logWarning("Writing review failed", error)),
    Effect.mapError(failed),
  );
  return keptReview(answer, { project, notes, cited });
});

export const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const settings = yield* Settings.Settings;
  const chatGpt = yield* ChatGpt.ChatGpt;
  const responses = yield* Responses;
  const writes = yield* Semaphore.make(1);
  const deps: WritingDeps = {
    fs: yield* FileSystem.FileSystem,
    path,
    settings,
    graph: yield* Graph.Graph,
    sources: yield* Sources.Sources,
    responses,
    writingFolder: writingFolderOf(settings, path),
    aiAccess: aiAccessOf(chatGpt, responses),
    website: yield* Website.Website,
    writes,
  };

  return Writing.of({
    list: list(deps),
    get: (id) => get(deps, id),
    create: (fields) => create(deps, fields),
    save: (input) => writes.withPermit(save(deps, input)),
    publish: (input) => writes.withPermit(publish(deps, input)),
    markPublished: (input) => writes.withPermit(markPublished(deps, input)),
    clearPublished: (id) => writes.withPermit(clearPublished(deps, id)),
    review: (id) => review(deps, id),
    tryWords: (input) => tryWords(deps, input),
  });
});

export const layer = Layer.effect(Writing, make);
