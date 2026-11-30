import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { type GraphNode, linkKey, type Session, toFileName } from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { useBlocker } from "@tanstack/react-router";
import { type RefObject, useEffect, useId, useRef, useState } from "react";

import {
  citedNumbers,
  insertMarker,
  type KeptQuote,
  keptQuotes,
  pagesOf,
  proposedLinksOf,
} from "../graph/newNote.ts";
import {
  composeBody,
  isRewritten,
  noteSegments,
  type Segment,
  type SegmentEdit,
  startEdit,
  withOwnTail,
} from "../graph/noteEdit.ts";
import { CARD_KEYS, cardsAtom } from "../state/cards.ts";
import { extendNoteAtom } from "../state/research.ts";
import { READING_LIST_KEYS } from "../state/readingLists.ts";
import { KEYS, noteTextKeys, saveNoteAtom } from "../state/vault.ts";

type Problem =
  | { readonly kind: "noTitle" }
  | { readonly kind: "taken"; readonly name: string }
  | { readonly kind: "missing"; readonly numbers: ReadonlyArray<number> }
  | { readonly kind: "page"; readonly reason: "not-kept" | "unreadable" | "quote-gone" };

interface Caret {
  readonly index: number;
  readonly at: number;
}

interface DeskInput {
  readonly node: GraphNode;
  readonly research: Session | null;
  readonly linked: ReadonlySet<string>;
  readonly onChanged: (changed: boolean) => void;
  readonly onClose: () => void;
  readonly onSaving: () => void;
  readonly onSaved: (id: string) => void | Promise<void>;
}

interface DeskDraft {
  readonly segments: ReadonlyArray<Segment>;
  readonly edits: ReadonlyArray<SegmentEdit>;
  readonly title: string;
  readonly correctedTitle: string | null;
  readonly page: string;
  readonly checked: ReadonlySet<string>;
}

export type RewriteDesk = ReturnType<typeof useRewriteDesk>;
type DeskView = ReturnType<typeof deskView>;

export function useRewriteDesk(input: DeskInput) {
  const { node, research, linked, onChanged, onClose, onSaving, onSaved } = input;
  const writeNote = useNoteWriter();
  const cards = useNoteCardCount(node);
  const ids = useRewriteIds();
  const draft = useDeskDraft(node);
  const view = deskView({ node, research, linked, draft });
  const refocusCancel = useRef(false);
  const saved = useRef(false);
  const caret = useCaret({ edits: draft.edits, lastOwn: view.lastOwn, setEdit: draft.setEdit });
  const blocker = useUnsavedGuard({ changed: view.changed, onChanged, saved });
  const asking = draft.discarding || blocker.status === "blocked";

  const discard = () => (blocker.status === "blocked" ? blocker.proceed() : onClose());
  const keepWriting = () => {
    refocusCancel.current = true;
    if (blocker.status === "blocked") blocker.reset();
    draft.setDiscarding(false);
  };
  const focusCancel = (button: HTMLButtonElement | null) => {
    if (button === null || !refocusCancel.current) return;
    refocusCancel.current = false;
    button.focus();
  };

  const submit = async () => {
    const found = deskProblem(view);
    if (found !== null) {
      draft.setProblem(found);
      return;
    }
    draft.setProblem(null);
    draft.setFailed(false);
    draft.setBusy(true);
    onSaving();
    const exit = await writeNote({
      note: noteOf(node, view, draft.page),
      session: research?.id ?? null,
      quotes: view.citedQuotes,
      links: view.checkedLinks,
    });
    if (Exit.isSuccess(exit)) {
      saved.current = true;
      void onSaved(exit.value);
      return;
    }
    draft.setBusy(false);
    const error = Option.getOrNull(Cause.findErrorOption(exit.cause));
    const { setProblem } = draft;
    if (error?._tag === "NoteNameTaken") setProblem({ kind: "taken", name: error.fileName });
    else if (error?._tag === "PageRefused") setProblem({ kind: "page", reason: error.reason });
    else draft.setFailed(true);
  };

  const cancel = () => (view.changed ? draft.setDiscarding(true) : onClose());

  return {
    ...draft,
    ...caret,
    view,
    cards,
    ids,
    asking,
    discard,
    keepWriting,
    focusCancel,
    submit,
    cancel,
  };
}

function useNoteWriter() {
  const save = useAtomSet(saveNoteAtom, { mode: "promiseExit" });
  const extend = useAtomSet(extendNoteAtom, { mode: "promiseExit" });
  return async ({
    note,
    session,
    quotes,
    links,
  }: {
    readonly note: ReturnType<typeof noteOf>;
    readonly session: string | null;
    readonly quotes: ReadonlyArray<KeptQuote>;
    readonly links: ReadonlyArray<string>;
  }) => {
    const renamed = toFileName(note.title) !== note.id;
    const keys = [
      ...noteTextKeys(renamed),
      ...CARD_KEYS.cards,
      ...(renamed ? READING_LIST_KEYS.lists : []),
    ];
    return quotes.length === 0 && links.length === 0
      ? await save({ payload: note, reactivityKeys: keys })
      : await extend({
          payload: {
            note,
            session,
            quotes: quotes.map(({ page: from, paragraph, text, number }) => ({
              page: from,
              paragraph,
              text,
              label: `q${number}`,
            })),
            links,
          },
          reactivityKeys: [...keys, ...KEYS.sources, ...KEYS.passages],
        });
  };
}

function useNoteCardCount(node: GraphNode): number {
  return AsyncResult.getOrElse(
    AsyncResult.map(
      useAtomValue(cardsAtom),
      (all) =>
        all.filter((card) => card.from !== null && linkKey(card.from) === linkKey(node.id)).length,
    ),
    () => 0,
  );
}

function useRewriteIds() {
  const title = useId();
  const titleError = useId();
  const page = useId();
  return { title, titleError, page };
}

function useDeskDraft(node: GraphNode) {
  const [segments] = useState(() =>
    withOwnTail(noteSegments(node.body, node.aiText && !node.aiTitle), node.body.length),
  );
  const [edits, setEdits] = useState<ReadonlyArray<SegmentEdit>>(() => segments.map(startEdit));
  const [title, setTitle] = useState(node.aiTitle ? "" : node.title);
  const [correctedTitle, setCorrectedTitle] = useState<string | null>(null);
  const [page, setPage] = useState(node.page ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [failed, setFailed] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());

  const setEdit = (index: number, change: Partial<SegmentEdit>) =>
    setEdits((all) => all.map((edit, at) => (at === index ? { ...edit, ...change } : edit)));
  const check = (note: string, on: boolean) =>
    setChecked((now) => {
      const next = new Set(now);
      if (on) next.add(note);
      else next.delete(note);
      return next;
    });

  return {
    segments,
    edits,
    title,
    setTitle,
    correctedTitle,
    setCorrectedTitle,
    page,
    setPage,
    busy,
    setBusy,
    problem,
    setProblem,
    failed,
    setFailed,
    discarding,
    setDiscarding,
    checked,
    setEdit,
    check,
  };
}

function useCaret({
  edits,
  lastOwn,
  setEdit,
}: {
  readonly edits: ReadonlyArray<SegmentEdit>;
  readonly lastOwn: number;
  readonly setEdit: (index: number, change: Partial<SegmentEdit>) => void;
}) {
  const caret = useRef<Caret | null>(null);
  const fields = useRef(new Map<number, HTMLTextAreaElement>());

  const cite = (quote: KeptQuote) => {
    const index = caret.current?.index ?? lastOwn;
    const edit = edits[index];
    if (edit === undefined) return;
    const next = insertMarker(edit.yours, caret.current?.at ?? edit.yours.length, quote.number);
    setEdit(index, { yours: next.text });
    caret.current = { index, at: next.caret };
    requestAnimationFrame(() => {
      const field = fields.current.get(index);
      field?.focus();
      field?.setSelectionRange(next.caret, next.caret);
    });
  };
  const keepField = (index: number, element: HTMLTextAreaElement | null) => {
    if (element === null) fields.current.delete(index);
    else fields.current.set(index, element);
  };
  const keepCaret = (index: number, at: number) => {
    caret.current = { index, at };
  };

  return { cite, keepField, keepCaret };
}

function useUnsavedGuard({
  changed,
  onChanged,
  saved,
}: {
  readonly changed: boolean;
  readonly onChanged: (changed: boolean) => void;
  readonly saved: RefObject<boolean>;
}) {
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the Note's page must know whether this desk holds unsaved words before it takes in a newer copy of the Note.
  useEffect(() => onChanged(changed), [changed, onChanged]);

  return useBlocker({
    shouldBlockFn: ({ current, next }) =>
      changed && !saved.current && current.pathname !== next.pathname,
    enableBeforeUnload: false,
    withResolver: true,
  });
}

function researchFinds(node: GraphNode, research: Session | null, linked: ReadonlySet<string>) {
  const base = Math.max(0, ...citedNumbers(node.body));
  const pages = research === null ? [] : pagesOf(research.entries);
  const quotes: ReadonlyArray<KeptQuote> = keptQuotes(pages)
    .filter((quote) => !node.body.includes(`“${quote.text}”`))
    .map((quote) => ({ ...quote, number: base + quote.number }));
  const links =
    research === null
      ? []
      : proposedLinksOf(research.entries).filter(
          (link) => !linked.has(linkKey(link.note)) && linkKey(link.note) !== linkKey(node.id),
        );
  return { base, pages, quotes, links };
}

function deskView({
  node,
  research,
  linked,
  draft,
}: {
  readonly node: GraphNode;
  readonly research: Session | null;
  readonly linked: ReadonlySet<string>;
  readonly draft: DeskDraft;
}) {
  const { segments, edits, title, correctedTitle, page, checked } = draft;
  const { base, pages, quotes, links } = researchFinds(node, research, linked);
  const titleRewritten = node.aiTitle && title.trim() !== "";
  const finalTitle = (
    !node.aiTitle || titleRewritten ? title : (correctedTitle ?? node.title)
  ).trim();
  const aiRuns = segments.filter((segment) => segment.kind === "ai").length;
  const total = aiRuns + (node.aiTitle ? 1 : 0);
  const deskTitle: "titleAi" | "titleOwn" = total > 0 ? "titleAi" : "titleOwn";
  const done =
    segments.filter((segment, index) => {
      const edit = edits[index];
      return segment.kind === "ai" && edit !== undefined && isRewritten(edit);
    }).length + (titleRewritten ? 1 : 0);
  const sides = total > 0;
  const { body, aiNote } = composeBody(segments, edits);
  const cited = new Set(citedNumbers(body).filter((number) => number > base));
  const citedQuotes = quotes.filter((quote) => cited.has(quote.number));
  const becoming = new Set(
    citedQuotes
      .filter((quote) => pages.find((other) => other.id === quote.page)?.source === null)
      .map((quote) => quote.page),
  ).size;
  const checkedLinks = links.map((link) => link.note).filter((note) => checked.has(note));
  const changed =
    finalTitle !== node.title ||
    (page.trim() === "" ? null : page.trim()) !== node.page ||
    body !== composeBody(segments, segments.map(startEdit)).body ||
    edits.some((edit) => edit.yourHeading.trim() !== "") ||
    checkedLinks.length > 0;
  const lastOwn = segments.findLastIndex((segment) => segment.kind === "own");
  const firstAi =
    node.aiTitle || !sides ? -1 : segments.findIndex((segment) => segment.kind === "ai");
  return {
    quotes,
    links,
    titleRewritten,
    finalTitle,
    total,
    deskTitle,
    done,
    sides,
    body,
    aiNote,
    cited,
    citedQuotes,
    becoming,
    checkedLinks,
    changed,
    lastOwn,
    firstAi,
  };
}

function deskProblem(view: DeskView): Problem | null {
  if (view.finalTitle === "") return { kind: "noTitle" };
  const missing = [...view.cited].filter(
    (number) => !view.quotes.some((quote) => quote.number === number),
  );
  if (missing.length > 0) return { kind: "missing", numbers: missing };
  return null;
}

function noteOf(node: GraphNode, view: DeskView, page: string) {
  return {
    id: node.id,
    title: view.finalTitle,
    aiTitle: node.aiTitle && !view.titleRewritten,
    page: page.trim() === "" ? null : page.trim(),
    body: view.body,
    aiNote: view.aiNote,
  };
}
