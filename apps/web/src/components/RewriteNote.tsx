import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { type GraphNode, linkKey, type Session, type Source, toFileName } from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { CircleAlert } from "lucide-react";
import { useBlocker } from "@tanstack/react-router";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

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
  type SegmentEdit,
  startEdit,
  withOwnTail,
} from "../graph/noteEdit.ts";
import { useT } from "../i18n/I18n.tsx";
import { CARD_KEYS, cardsAtom } from "../state/cards.ts";
import { extendNoteAtom } from "../state/research.ts";
import { READING_LIST_KEYS } from "../state/readingLists.ts";
import { KEYS, noteTextKeys, saveNoteAtom } from "../state/vault.ts";
import { Apparatus, LinkChoices } from "./NewNote.tsx";
import type { WikilinkPart } from "./NoteText.tsx";
import { AiCorrectable, SegmentRow, Yours } from "./RewriteRows.tsx";
import { CallNumber, Panel } from "./ui.tsx";

export interface Linking {
  readonly notes: number;
  readonly sources: number;
}

type Problem =
  | { readonly kind: "noTitle" }
  | { readonly kind: "taken"; readonly name: string }
  | { readonly kind: "missing"; readonly numbers: ReadonlyArray<number> }
  | { readonly kind: "page"; readonly reason: "not-kept" | "unreadable" | "quote-gone" };

interface Caret {
  readonly index: number;
  readonly at: number;
}

export function RewriteNote({
  node,
  source,
  linking,
  renderLink,
  research,
  linked,
  onChanged,
  onClose,
  onSaving,
  onSaved,
}: {
  readonly node: GraphNode;
  readonly source: Source | undefined;
  readonly linking: Linking;
  readonly renderLink: (part: WikilinkPart) => ReactNode;
  readonly research: Session | null;
  readonly linked: ReadonlySet<string>;
  readonly onChanged: (changed: boolean) => void;
  readonly onClose: () => void;
  readonly onSaving: () => void;
  readonly onSaved: (id: string) => void | Promise<void>;
}) {
  const t = useT();
  const save = useAtomSet(saveNoteAtom, { mode: "promiseExit" });
  const extend = useAtomSet(extendNoteAtom, { mode: "promiseExit" });
  const cards = AsyncResult.getOrElse(
    AsyncResult.map(
      useAtomValue(cardsAtom),
      (all) =>
        all.filter((card) => card.from !== null && linkKey(card.from) === linkKey(node.id)).length,
    ),
    () => 0,
  );
  const titleId = useId();
  const titleErrorId = useId();
  const pageId = useId();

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
  const refocusCancel = useRef(false);
  const saved = useRef(false);
  const caret = useRef<Caret | null>(null);
  const fields = useRef(new Map<number, HTMLTextAreaElement>());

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

  const titleRewritten = node.aiTitle && title.trim() !== "";
  const finalTitle = (
    !node.aiTitle || titleRewritten ? title : (correctedTitle ?? node.title)
  ).trim();
  const aiRuns = segments.filter((segment) => segment.kind === "ai").length;
  const total = aiRuns + (node.aiTitle ? 1 : 0);
  const deskTitle = total > 0 ? "titleAi" : "titleOwn";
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

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the Note's page must know whether this desk holds unsaved words before it takes in a newer copy of the Note.
  useEffect(() => onChanged(changed), [changed, onChanged]);

  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      changed && !saved.current && current.pathname !== next.pathname,
    enableBeforeUnload: false,
    withResolver: true,
  });
  const asking = discarding || blocker.status === "blocked";

  const discard = () => (blocker.status === "blocked" ? blocker.proceed() : onClose());
  const keepWriting = () => {
    refocusCancel.current = true;
    if (blocker.status === "blocked") blocker.reset();
    setDiscarding(false);
  };

  const lastOwn = segments.findLastIndex((segment) => segment.kind === "own");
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

  const setEdit = (index: number, change: Partial<SegmentEdit>) =>
    setEdits((all) => all.map((edit, at) => (at === index ? { ...edit, ...change } : edit)));

  const submit = async () => {
    if (finalTitle === "") {
      setProblem({ kind: "noTitle" });
      return;
    }
    const missing = [...cited].filter((number) => !quotes.some((quote) => quote.number === number));
    if (missing.length > 0) {
      setProblem({ kind: "missing", numbers: missing });
      return;
    }
    setProblem(null);
    setFailed(false);
    setBusy(true);
    onSaving();
    const note = {
      id: node.id,
      title: finalTitle,
      aiTitle: node.aiTitle && !titleRewritten,
      page: page.trim() === "" ? null : page.trim(),
      body,
      aiNote,
    };
    const renamed = toFileName(finalTitle) !== node.id;
    const keys = [
      ...noteTextKeys(renamed),
      ...CARD_KEYS.cards,
      ...(renamed ? READING_LIST_KEYS.lists : []),
    ];
    const exit =
      citedQuotes.length === 0 && checkedLinks.length === 0
        ? await save({ payload: note, reactivityKeys: keys })
        : await extend({
            payload: {
              note,
              session: research?.id ?? null,
              quotes: citedQuotes.map(({ page: from, paragraph, text, number }) => ({
                page: from,
                paragraph,
                text,
                label: `q${number}`,
              })),
              links: checkedLinks,
            },
            reactivityKeys: [...keys, ...KEYS.sources, ...KEYS.passages],
          });
    if (Exit.isSuccess(exit)) {
      saved.current = true;
      void onSaved(exit.value);
      return;
    }
    setBusy(false);
    const error = Option.getOrNull(Cause.findErrorOption(exit.cause));
    if (error?._tag === "NoteNameTaken") setProblem({ kind: "taken", name: error.fileName });
    else if (error?._tag === "PageRefused") setProblem({ kind: "page", reason: error.reason });
    else setFailed(true);
  };

  const cancel = () => (changed ? setDiscarding(true) : onClose());
  const firstAi =
    node.aiTitle || !sides ? -1 : segments.findIndex((segment) => segment.kind === "ai");

  const titleField = (
    <textarea
      id={titleId}
      className="write__title rewrite__title"
      rows={1}
      value={title}
      placeholder={node.aiTitle ? t.rewrite.titlePlaceholder : undefined}
      aria-invalid={problem?.kind === "noTitle" || problem?.kind === "taken" || undefined}
      aria-describedby={
        problem?.kind === "noTitle" || problem?.kind === "taken" ? titleErrorId : undefined
      }
      readOnly={busy}
      onChange={(event) => {
        setTitle(event.target.value.replace(/\n/g, " "));
        setProblem(null);
      }}
      spellCheck
      autoFocus={firstAi === -1}
    />
  );

  return (
    <Panel
      title={node.kind === "person" ? t.people.wordsLabel(node.title) : t.rewrite[deskTitle]}
      initial="accent"
      meta={
        source === undefined ? undefined : (
          <span className="rewrite__source">
            <CallNumber source={source} page={node.page} />
            <span>{source.title}</span>
          </span>
        )
      }
    >
      <form
        className={sides ? "rewrite" : "rewrite rewrite--own"}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || busy) return;
          event.preventDefault();
          if (asking) keepWriting();
          else cancel();
        }}
      >
        {sides ? (
          <div className="rewrite__row rewrite__heads" aria-hidden="true">
            <p className="rewrite__head">{t.rewrite.aiColumn}</p>
            <p className="rewrite__head">{t.rewrite.yourColumn}</p>
          </div>
        ) : null}

        <div className="rewrite__row">
          {sides ? (
            <div
              className="rewrite__cell rewrite__cell--ai"
              data-replaced={titleRewritten || undefined}
            >
              {node.aiTitle ? (
                <AiCorrectable
                  busy={busy}
                  scope="title"
                  corrected={correctedTitle}
                  onCorrect={() => setCorrectedTitle(node.title)}
                  onUndo={() => setCorrectedTitle(null)}
                  field={
                    <textarea
                      className="write__title rewrite__title"
                      rows={1}
                      aria-label={t.aiText.title}
                      value={correctedTitle ?? ""}
                      readOnly={busy}
                      onChange={(event) =>
                        setCorrectedTitle(event.target.value.replace(/\n/g, " "))
                      }
                      spellCheck
                    />
                  }
                >
                  <h3 className="graph__title">{node.title}</h3>
                </AiCorrectable>
              ) : null}
            </div>
          ) : null}
          <div className="rewrite__cell">
            <label className={sides ? "sr-only" : "field__label"} htmlFor={titleId}>
              {node.aiTitle ? t.rewrite.titleYours : t.rewrite.titleLabel}
            </label>
            {titleField}
            {problem?.kind === "noTitle" || problem?.kind === "taken" ? (
              <p className="field__error" id={titleErrorId} role="alert">
                <CircleAlert className="call__icon" aria-hidden="true" />
                {problem.kind === "noTitle" ? t.rewrite.noTitle : t.rewrite.nameTaken(problem.name)}
              </p>
            ) : null}
            {titleRewritten ? <Yours /> : null}
            {finalTitle !== node.title && finalTitle !== "" ? (
              <p className="field__hint">
                {t.rewrite.renames(linking.notes, linking.sources, cards)}
              </p>
            ) : null}
            {node.kind === "person" ? null : (
              <label className="write__page rewrite__page" htmlFor={pageId}>
                {source?.kind === "video" ? t.watch.time : t.rewrite.page}
                <input
                  id={pageId}
                  className="input"
                  placeholder={source?.kind === "video" ? t.watch.timePlaceholder : undefined}
                  value={page}
                  readOnly={busy}
                  onChange={(event) => setPage(event.target.value)}
                />
              </label>
            )}
          </div>
        </div>

        {segments.map((segment, index) => {
          const edit = edits[index] ?? startEdit(segment);
          return (
            <SegmentRow
              key={segment.at}
              segment={segment}
              edit={edit}
              sides={sides}
              renderLink={renderLink}
              autoFocus={index === firstAi}
              busy={busy}
              tail={index === segments.length - 1 && segment.markdown === "" && index > 0}
              field={(element) => {
                if (element === null) fields.current.delete(index);
                else fields.current.set(index, element);
              }}
              onCaret={(at) => {
                caret.current = { index, at };
              }}
              onEdit={(change) => setEdit(index, change)}
            />
          );
        })}

        {research === null ? null : (
          <Apparatus quotes={quotes} cited={cited} busy={busy} onCite={cite} />
        )}
        {links.length === 0 ? null : (
          <LinkChoices
            links={links}
            checked={checked}
            busy={busy}
            onCheck={(note, on) =>
              setChecked((now) => {
                const next = new Set(now);
                if (on) next.add(note);
                else next.delete(note);
                return next;
              })
            }
          />
        )}

        <div className="rewrite__foot">
          {asking ? (
            <div
              className="rewrite__discard"
              role="alertdialog"
              aria-label={t.rewrite.discardQuestion}
            >
              <p>{t.rewrite.discardQuestion}</p>
              <button type="button" className="button" onClick={discard}>
                {t.rewrite.discard}
              </button>
              <button
                type="button"
                className="button button--quiet"
                autoFocus
                onClick={keepWriting}
              >
                {t.rewrite.keepWriting}
              </button>
            </div>
          ) : (
            <>
              <button type="submit" className="button button--primary" disabled={busy}>
                {busy ? t.rewrite.saving : t.rewrite.save}
              </button>
              <button
                ref={(button) => {
                  if (button === null || !refocusCancel.current) return;
                  refocusCancel.current = false;
                  button.focus();
                }}
                type="button"
                className="button button--quiet"
                disabled={busy}
                onClick={cancel}
              >
                {t.rewrite.cancel}
              </button>
              {total > 0 ? (
                <span className="rewrite__progress" aria-live="polite">
                  {t.rewrite.progress(done, total)}
                </span>
              ) : becoming > 0 ? (
                <span className="rewrite__progress" aria-live="polite">
                  {t.notePage.citedBecome(becoming)}
                </span>
              ) : null}
            </>
          )}
          {problem?.kind === "missing" || problem?.kind === "page" ? (
            <p className="field__error rewrite__failed" role="alert">
              <CircleAlert className="call__icon" aria-hidden="true" />
              {problem.kind === "missing"
                ? t.newNote.citesMissing(problem.numbers)
                : t.newNote.pageProblems[problem.reason]}
            </p>
          ) : null}
          {failed ? (
            <p className="field__error rewrite__failed" role="alert">
              <CircleAlert className="call__icon" aria-hidden="true" />
              {t.rewrite.saveFailed}
            </p>
          ) : null}
        </div>
      </form>
    </Panel>
  );
}
