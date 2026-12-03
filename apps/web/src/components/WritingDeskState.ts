import { useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  linkKey,
  outsideWebLink,
  type PublicationRecord,
  postFileName,
  referenceToken,
  type ResolvedReference,
  resolveWith,
  unresolvedReferences,
  type WritingProject,
  type WritingReview,
} from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useEffect, useId, useRef, useState } from "react";

import { graphReferences, hugWord, proseWords, referenceLead } from "../domain/writing.ts";
import { useT } from "../i18n/I18n.tsx";
import { graphAtom, settingsAtom, sourcesAtom } from "../state/vault.ts";
import {
  clearPublishedAtom,
  markPublishedAtom,
  publishWritingAtom,
  reviewWritingAtom,
  WRITING_KEYS,
} from "../state/writing.ts";
import type { ProseHandle } from "./ProseEditor.tsx";
import { flaggedKeys, referenceKey } from "./proseReferences.ts";
import { useDeskTries } from "./TriesSlip.tsx";
import type { CiteTarget, CloseReason } from "./WritingCite.tsx";
import { isMac, type PublishState, type ReviewState } from "./WritingDeskBar.tsx";
import { moveGraphMemory } from "./WritingGraph.tsx";
import { useDeskLayout } from "./WritingLayout.tsx";
import { shownReview, useMarginPlacement } from "./WritingMargins.tsx";
import type { OverviewHandle } from "./WritingOverview.tsx";
import { movePencilMemory, useDeskPencil } from "./WritingPencil.tsx";
import { useWebsiteStatus } from "./WebsiteStatus.tsx";
import { useWritingSave } from "./WritingSave.ts";
import { useDeskWebLink } from "./WritingWebLink.tsx";

const fileNameOf = (file: string) => file.split(/[\\/]/u).pop() ?? file;

const twoDigits = (value: number) => String(value).padStart(2, "0");

export const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
};

type DeskSheetState = "site" | "mark" | "clear" | { readonly replace: string } | null;

interface CiteHow {
  readonly editing?: CiteTarget["editing"];
  readonly focusPage?: boolean;
  readonly typed?: boolean | undefined;
}

function useDeskBasics(project: WritingProject, onRenamed: (id: string) => void) {
  const t = useT();
  const deskId = useId();
  const graphKey = useRef(project.id);
  const leaf = useRef<HTMLElement | null>(null);
  const saving = useWritingSave(project, (id) => {
    moveGraphMemory(graphKey.current, id);
    movePencilMemory(graphKey.current, id);
    graphKey.current = id;
    onRenamed(id);
  });
  return { t, deskId, graphKey, leaf, ...saving };
}

function useDeskStates(project: WritingProject) {
  const [titleInput, setTitleInput] = useState(project.title);
  const [mode, setMode] = useState<"write" | "proof">("write");
  const [published, setPublished] = useState<PublicationRecord | null>(project.published);
  const [review, setReview] = useState<WritingReview | null>(null);
  const [reviewedBody, setReviewedBody] = useState<string | null>(null);
  const [reviewState, setReviewState] = useState<ReviewState>("idle");
  const [cite, setCite] = useState<CiteTarget | null>(null);
  const [sheet, setSheet] = useState<DeskSheetState>(null);
  const [publish, setPublish] = useState<PublishState>({ kind: "idle" });
  const [trail, setTrail] = useState<ReadonlyArray<string>>([]);
  const [reading, setReading] = useState<string | null>(null);
  return {
    titleInput,
    setTitleInput,
    mode,
    setMode,
    published,
    setPublished,
    review,
    setReview,
    reviewedBody,
    setReviewedBody,
    reviewState,
    setReviewState,
    cite,
    setCite,
    sheet,
    setSheet,
    publish,
    setPublish,
    trail,
    setTrail,
    reading,
    setReading,
  };
}

type DeskBasics = ReturnType<typeof useDeskBasics>;
type DeskStates = ReturnType<typeof useDeskStates>;

function useDeskTools(pieceId: string, basics: DeskBasics, states: DeskStates) {
  const { fields, update, savedId, leaf, graphKey } = basics;
  const { mode, setMode, setCite } = states;
  const editor = useRef<ProseHandle | null>(null);
  const { leftMargin, rightMargin, editorBox, latestPlace } = useMarginPlacement(editor, mode);
  const tries = useDeskTries(editor, editorBox, {
    fields,
    onSaved: (saved) => update({ tries: saved }),
  });
  const webLink = useDeskWebLink(editor, editorBox, () => setCite(null));
  const graph = AsyncResult.getOrElse(useAtomValue(graphAtom), () => null);
  const overviewMap = useRef<OverviewHandle | null>(null);
  const layout = useDeskLayout({
    pieceId,
    savedId,
    mode,
    setMode,
    editor,
    editorBox,
    leaf,
    graphReady: graph !== null,
  });
  const pencil = useDeskPencil(graphKey, fields.language, layout.focus);
  return {
    editor,
    leftMargin,
    rightMargin,
    editorBox,
    latestPlace,
    tries,
    webLink,
    graph,
    overviewMap,
    ...layout,
    pencil,
  };
}

function useDeskData() {
  const sources = AsyncResult.getOrElse(useAtomValue(sourcesAtom), () => null);
  const settings = AsyncResult.getOrElse(useAtomValue(settingsAtom), () => null);
  const reviewWriting = useAtomSet(reviewWritingAtom, { mode: "promiseExit" });
  const publishWriting = useAtomSet(publishWritingAtom, { mode: "promiseExit" });
  const markPublished = useAtomSet(markPublishedAtom, { mode: "promiseExit" });
  const clearPublished = useAtomSet(clearPublishedAtom, { mode: "promiseExit" });
  const websiteStatus = useWebsiteStatus();
  return {
    sources,
    settings,
    reviewWriting,
    publishWriting,
    markPublished,
    clearPublished,
    websiteStatus,
  };
}

type DeskCore = DeskBasics &
  DeskStates &
  ReturnType<typeof useDeskTools> &
  ReturnType<typeof useDeskData>;

const isSending = (publish: PublishState, status: DeskCore["websiteStatus"], id: string) =>
  publish.kind === "sent" && status?._tag === "Building" && status.id === id;

const deskView = (core: DeskCore) => {
  const { graph, sources, settings, fields, review, reviewedBody, published, saveState, t } = core;
  const { websiteStatus, publish, savedId } = core;
  const lookup = graph === null || sources === null ? null : graphReferences(graph.nodes, sources);
  const references =
    lookup === null ? unresolvedReferences(fields.body) : resolveWith(fields.body, lookup);
  const flagged = flaggedKeys(
    references
      .filter((reference) => reference.problems.length > 0)
      .map((reference) => referenceKey(reference.target, reference.location)),
  );
  const shown = reviewedBody === null ? null : shownReview(review, fields.body, references);
  return {
    nodes: graph?.nodes ?? [],
    lookup,
    references,
    flagged,
    shown,
    claims: shown?.claims ?? [],
    suggestions: shown?.suggestions ?? [],
    words: proseWords(fields.body),
    shortcut: isMac() ? "⌘K" : "Ctrl+K",
    titleError: saveState === "taken" ? t.writing.titleTaken : null,
    siteFolder: settings?.settings.siteFolder ?? null,
    website: settings?.settings.siteGitHub ?? null,
    sent: isSending(publish, websiteStatus, savedId.current),
    postFile: postFileName(published?.date ?? today(), fields.title),
  };
};

export type DeskState = DeskCore & ReturnType<typeof deskView>;

const runReviewOf = (desk: DeskState) => async () => {
  const { setReviewState, setPublish, save, fields, reviewWriting, savedId } = desk;
  setReviewState("running");
  setPublish((now) => (now.kind === "writing" ? now : { kind: "idle" }));
  if (!(await save(fields))) {
    setReviewState("failed");
    return;
  }
  const exit = await reviewWriting({ payload: { id: savedId.current } });
  if (Exit.isSuccess(exit)) {
    desk.setReview(exit.value);
    desk.setReviewedBody(fields.body);
    setReviewState("done");
    return;
  }
  const error = Cause.findErrorOption(exit.cause);
  setReviewState(
    Option.isSome(error) &&
      error.value._tag === "WritingReviewUnavailable" &&
      error.value.reason === "off"
      ? "off"
      : "failed",
  );
};

const runPublishOf = (desk: DeskState) => async (replace: boolean) => {
  const { setSheet, setPublish, save, fields, publishWriting, savedId } = desk;
  setSheet(null);
  setPublish({ kind: "writing" });
  if (!(await save(fields))) {
    setPublish({ kind: "failed" });
    return;
  }
  const exit = await publishWriting({
    payload: { id: savedId.current, replace },
    reactivityKeys: WRITING_KEYS.list,
  });
  if (Exit.isSuccess(exit)) {
    const outcome = exit.value;
    if (outcome._tag === "Sent") {
      setPublish({ kind: "sent" });
      return;
    }
    desk.setPublished(outcome.record);
    setPublish({ kind: "written", file: fileNameOf(outcome.record.file ?? desk.postFile) });
    return;
  }
  const error = Cause.findErrorOption(exit.cause);
  const tag = Option.isSome(error) ? error.value._tag : null;
  if (Option.isSome(error) && error.value._tag === "WebsiteUnavailable") {
    setPublish({ kind: "not-sent", reason: error.value.reason });
  } else if (tag === "SiteFolderNotSet" || tag === "SiteFolderUnavailable") {
    setPublish({ kind: "idle" });
    setSheet("site");
  } else if (Option.isSome(error) && error.value._tag === "PublicationExists") {
    setPublish({ kind: "idle" });
    setSheet({ replace: fileNameOf(error.value.file) });
  } else {
    setPublish({ kind: "failed" });
  }
};

const runMarkOf =
  (desk: DeskState) =>
  async (input: { readonly date: string; readonly url: string | null }): Promise<boolean> => {
    const { setSheet, setPublish, save, fields, markPublished, savedId } = desk;
    if (!(await save(fields))) return false;
    const exit = await markPublished({
      payload: { id: savedId.current, ...input },
      reactivityKeys: WRITING_KEYS.list,
    });
    if (Exit.isFailure(exit)) return false;
    desk.setPublished(exit.value);
    setPublish({ kind: "idle" });
    setSheet(null);
    return true;
  };

const runClearOf = (desk: DeskState) => async (): Promise<boolean> => {
  const { setSheet, save, fields, clearPublished, savedId } = desk;
  if (!(await save(fields))) return false;
  const exit = await clearPublished({
    payload: { id: savedId.current },
    reactivityKeys: WRITING_KEYS.list,
  });
  if (Exit.isFailure(exit)) return false;
  desk.setPublished(exit.value.published);
  setSheet(null);
  return true;
};

const openCiteOf =
  ({ editor, editorBox, webLink, setCite }: DeskState) =>
  (from: number, to: number, how: CiteHow = {}) => {
    const { editing = null, focusPage = false, typed = false } = how;
    const line = editor.current?.bottomOf(from) ?? 0;
    const box = editorBox.current?.offsetTop ?? 0;
    webLink.close();
    setCite({ from, to, top: box + line + 8, editing, focusPage, typed, opened: Date.now() });
  };

const closeCiteOf =
  ({ cite, setCite, editor }: DeskState) =>
  (reason: CloseReason) => {
    const closing = cite;
    setCite(null);
    if (closing?.typed === true && reason === "escape") {
      editor.current?.replace(closing.from, closing.from, "[[");
    } else if (reason === "escape") {
      window.requestAnimationFrame(() => editor.current?.focus());
    }
  };

const insertReferenceOf =
  ({ cite, setCite, fields, nodes, sources, editor }: DeskState) =>
  (target: string, page: string | null) => {
    if (cite === null) return;
    const { editing } = cite;
    const { from, to } = editing === null ? outsideWebLink(fields.body, cite.from, cite.to) : cite;
    setCite(null);
    const node = nodes.find((other) => linkKey(other.id) === linkKey(target));
    const sourceId = node?.kind === "note" ? node.sourceId : target;
    const video =
      sources?.find((source) => linkKey(source.id) === linkKey(sourceId ?? ""))?.kind === "video";
    const token = referenceToken(target, page, video);
    const at = editing !== null || from === to ? hugWord(fields.body, from) : from;
    editor.current?.replace(at, to, at < from && editing === null ? `${token} ` : token);
  };

const removeReferenceOf =
  ({ cite, setCite, fields, editor }: DeskState) =>
  () => {
    if (cite === null) return;
    const { from, to } = cite;
    setCite(null);
    editor.current?.replace(referenceLead(fields.body, from), to, "");
  };

const deskActions = (desk: DeskState) => {
  const openCite = openCiteOf(desk);
  const editReference = (
    reference: Pick<ResolvedReference, "start" | "end" | "target" | "location">,
    focusPage = false,
  ) =>
    openCite(reference.start, reference.end, {
      editing: { target: reference.target, location: reference.location },
      focusPage,
    });
  return {
    runReview: runReviewOf(desk),
    runPublish: runPublishOf(desk),
    runMark: runMarkOf(desk),
    runClear: runClearOf(desk),
    openCite,
    editReference,
    closeCite: closeCiteOf(desk),
    insertReference: insertReferenceOf(desk),
    removeReference: removeReferenceOf(desk),
    addPage: (reference: ResolvedReference) => editReference(reference, true),
  };
};

export type DeskActions = ReturnType<typeof deskActions>;

function useWebsiteOnline({ websiteStatus, savedId, setPublished, setPublish }: DeskCore) {
  const online =
    websiteStatus?._tag === "Online" && websiteStatus.id === savedId.current ? websiteStatus : null;
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- takes the Publication from the server's website stream into the desk's published state, which marking and clearing also change
  useEffect(() => {
    if (online === null) return;
    setPublished(online.record);
    setPublish((now) => (now.kind === "sent" ? { kind: "idle" } : now));
  }, [online, setPublished, setPublish]);
}

export function useDesk(project: WritingProject, onRenamed: (id: string) => void) {
  const basics = useDeskBasics(project, onRenamed);
  const states = useDeskStates(project);
  const tools = useDeskTools(project.id, basics, states);
  const data = useDeskData();
  const core: DeskCore = { ...basics, ...states, ...tools, ...data };
  useWebsiteOnline(core);
  const desk: DeskState = { ...core, ...deskView(core) };
  return { desk, act: deskActions(desk) };
}
