import {
  type Article,
  type ArticlePassage,
  openQuestion,
  type Session,
  type Source,
} from "@glose/contracts";
import { TriangleAlert } from "lucide-react";
import {
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useEffect,
  useRef,
} from "react";

import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { passageKey, type PassageState, type States } from "./readerState.ts";
import { Apparatus } from "./ReaderParts.tsx";
import { NeedsChatGpt } from "./Session.tsx";

export interface ReaderNotice {
  readonly text: string;
  readonly reopen: string | null;
}

export interface Selected {
  readonly below: boolean;
  readonly n: number;
  readonly start: number;
  readonly end: number;
  readonly top: number;
  readonly left: number;
}

export interface SelectionRead {
  readonly selected: Selected | null;
  readonly problem: "outside" | "clipped" | null;
}

const NOTHING: SelectionRead = { selected: null, problem: null };

const startElementOf = (range: Range) =>
  range.startContainer instanceof Element
    ? range.startContainer
    : range.startContainer.parentElement;

const rangeInUnit = (text: HTMLElement, range: Range) => {
  const within = document.createRange();
  within.setStart(range.startContainer, range.startOffset);
  const clipped = !text.contains(range.endContainer);
  if (clipped) within.setEnd(text, text.childNodes.length);
  else within.setEnd(range.endContainer, range.endOffset);
  return { within, clipped };
};

const opensBelow = (text: HTMLElement, box: DOMRect, column: HTMLElement | null) => {
  const scroller = column?.getBoundingClientRect().top ?? 0;
  const unitTop = text.getBoundingClientRect().top;
  const afterHeading =
    text.closest(".unit")?.previousElementSibling?.classList.contains("article__heading") === true;
  return box.top - scroller < 64 || (afterHeading && box.top - unitTop < 12);
};

export const readSelectionIn = (
  leaf: HTMLElement | null,
  column: HTMLElement | null,
): SelectionRead => {
  const selection = window.getSelection();
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0 || leaf === null) {
    return NOTHING;
  }
  const range = selection.getRangeAt(0);
  const startNode = startElementOf(range);
  const text = startNode?.closest<HTMLElement>("[data-unit-text]");
  if (text == null || !leaf.contains(text)) {
    const outside =
      startNode != null && leaf.contains(startNode) && selection.toString().trim() !== "";
    return { selected: null, problem: outside ? "outside" : null };
  }
  const n = Number(text.dataset["unitText"]);
  const before = document.createRange();
  before.setStart(text, 0);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const { within, clipped } = rangeInUnit(text, range);
  if (within.toString().trim() === "") return NOTHING;
  const box = within.getBoundingClientRect();
  const frame = leaf.getBoundingClientRect();
  const below = opensBelow(text, box, column);
  return {
    selected: {
      n,
      start,
      end: start + within.toString().length,
      top: below ? box.bottom - frame.top : box.top - frame.top,
      left: box.left - frame.left + box.width / 2,
      below,
    },
    problem: clipped ? "clipped" : null,
  };
};

export function MarkBar({
  selected,
  busy,
  place,
  onMark,
}: {
  readonly selected: Selected;
  readonly busy: boolean;
  readonly place: (bar: HTMLDivElement | null) => void;
  readonly onMark: (thenDeeper: boolean) => void;
}) {
  const t = useT();
  return (
    <div
      className="markbar"
      ref={place}
      role="toolbar"
      aria-label={t.reader.markBar}
      data-below={selected.below ? "" : undefined}
      style={{ top: selected.top, left: selected.left }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <button
        type="button"
        className="markbar__button"
        disabled={busy}
        aria-keyshortcuts="M"
        onClick={() => onMark(false)}
      >
        {busy ? t.reader.marking : t.reader.mark}
        <kbd className="markbar__key" aria-hidden="true">
          {t.reader.markKey}
        </kbd>
      </button>
      <span className="markbar__rule" aria-hidden="true" />
      <button
        type="button"
        className="markbar__button"
        disabled={busy}
        aria-keyshortcuts="D"
        onClick={() => onMark(true)}
      >
        {t.reader.markDeeper}
        <kbd className="markbar__key" aria-hidden="true">
          {t.reader.deeperKey}
        </kbd>
      </button>
    </div>
  );
}

export function ReaderFoot({
  notice,
  onReopen,
  children,
}: {
  readonly notice: ReaderNotice | null;
  readonly onReopen: (key: string) => void;
  readonly children: ReactNode;
}) {
  const t = useT();
  return (
    <div className="reader__foot">
      <p className="reader__notice" role="status">
        {notice === null ? null : (
          <>
            <TriangleAlert className="reader__notice-icon" aria-hidden="true" />
            {notice.text}
            {notice.reopen === null ? null : (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  if (notice.reopen !== null) onReopen(notice.reopen);
                }}
              >
                {t.reader.margin.reopen}
              </button>
            )}
          </>
        )}
      </p>
      {children}
    </div>
  );
}

export const NOTES = "notes";

const lostParagraph = (key: string) => Number(key.split(":")[0]);

const lostNotice = (
  lost: string | undefined,
  notice: ReaderNotice | null,
  t: Messages,
): ReaderNotice | null => {
  if (lost === undefined) return notice;
  return {
    text: lost === NOTES ? t.reader.margin.lostNotes : t.reader.margin.lost(lostParagraph(lost)),
    reopen: lost,
  };
};

export interface SelectionDesk {
  readonly selected: Selected | null;
  readonly setSelected: Dispatch<SetStateAction<Selected | null>>;
  readonly setNotice: Dispatch<SetStateAction<ReaderNotice | null>>;
  readonly setCurrent: Dispatch<SetStateAction<string | null>>;
  readonly say: (text: string | null) => void;
  readonly leafRef: RefObject<HTMLElement | null>;
  readonly columnRef: RefObject<HTMLDivElement | null>;
}

export function useSelectionReading(
  { leafRef, columnRef, setSelected, setNotice, say }: SelectionDesk,
  t: Messages,
) {
  const readSelection = () => {
    const read = readSelectionIn(leafRef.current, columnRef.current);
    setSelected(read.selected);
    if (read.problem === "outside") say(t.reader.notHere);
    else if (read.selected !== null) {
      say(read.problem === "clipped" ? t.reader.oneParagraph(read.selected.n) : null);
    }
  };

  const readLater = useRef(0);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the DOM: a selection the reader clears takes the mark bar away, and a touch selection shows it once it settles.
  useEffect(() => {
    const onChange = () => {
      const selection = window.getSelection();
      window.clearTimeout(readLater.current);
      if (selection === null || selection.isCollapsed) {
        setSelected(null);
        setNotice((now) => (now?.reopen == null ? null : now));
      } else readLater.current = window.setTimeout(readSelection, 350);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      window.clearTimeout(readLater.current);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [readSelection, setSelected, setNotice]);
  return readSelection;
}

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName));

export interface ReaderKeys {
  readonly current: ArticlePassage | null;
  readonly canGoDeeper: (passage: ArticlePassage) => boolean;
  readonly deeper: (passage: string) => Promise<void>;
  readonly markSelected: (thenDeeper: boolean) => Promise<void>;
}

export function useReaderKeys(
  { selected, setSelected, setCurrent, say }: SelectionDesk,
  { current, canGoDeeper, deeper, markSelected }: ReaderKeys,
) {
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the keyboard: M, D and Esc act on the selection in the text.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || editable(event.target)) return;
      if (event.key === "Escape") {
        if (selected === null) {
          setCurrent(null);
        } else {
          window.getSelection()?.removeAllRanges();
          setSelected(null);
        }
        say(null);
        return;
      }
      if (selected === null) {
        if ((event.key === "d" || event.key === "D") && current !== null && canGoDeeper(current)) {
          event.preventDefault();
          void deeper(current.id);
        }
        return;
      }
      if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        void markSelected(false);
      } else if (event.key === "d" || event.key === "D") {
        event.preventDefault();
        void markSelected(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, markSelected, current, canGoDeeper, deeper, say, setCurrent, setSelected]);
}

export interface FootDesk {
  readonly unsaved: ReadonlyMap<string, string>;
  readonly notice: ReaderNotice | null;
  readonly visible: ReadonlySet<number>;
  readonly setCurrent: (key: string | null) => void;
}

export function ReaderFootBar({
  source,
  article,
  states,
  current,
  desk,
  onOpen,
}: {
  readonly source: Source;
  readonly article: Article;
  readonly states: States;
  readonly current: ArticlePassage | null;
  readonly desk: FootDesk;
  readonly onOpen: (id: string) => void;
}) {
  const t = useT();
  const { unsaved, notice, visible, setCurrent } = desk;
  const openKey = current === null ? NOTES : passageKey(current);
  const lost = [...unsaved.keys()]
    .filter((key) => key.startsWith(`${source.id}|`))
    .map((key) => key.slice(source.id.length + 1))
    .find((key) => key !== openKey);
  return (
    <ReaderFoot
      notice={lostNotice(lost, notice, t)}
      onReopen={(key) => setCurrent(key === NOTES ? null : key)}
    >
      <Apparatus
        passages={article.passages.filter((passage) => visible.has(passage.n))}
        states={states}
        current={current?.id ?? null}
        onOpen={onOpen}
      />
    </ReaderFoot>
  );
}

const seeParagraph = (
  record: IntersectionObserverEntry,
  seen: Set<number>,
  setAtEnd: (atEnd: boolean) => void,
) => {
  const target = record.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.dataset["end"] !== undefined) {
    setAtEnd(record.isIntersecting);
    return;
  }
  const n = Number(target.dataset["n"]);
  if (record.isIntersecting) seen.add(n);
  else seen.delete(n);
};

interface InViewDesk {
  readonly markdown: string;
  readonly leafRef: RefObject<HTMLElement | null>;
  readonly setAtEnd: Dispatch<SetStateAction<boolean>>;
  readonly setVisible: Dispatch<SetStateAction<ReadonlySet<number>>>;
}

const watchParagraphs = (
  leaf: HTMLElement,
  { setAtEnd, setVisible }: Pick<InViewDesk, "setAtEnd" | "setVisible">,
) => {
  const seen = new Set<number>();
  const observer = new IntersectionObserver(
    (records) => {
      for (const record of records) {
        seeParagraph(record, seen, setAtEnd);
      }
      setVisible((before) =>
        before.size === seen.size && [...seen].every((n) => before.has(n)) ? before : new Set(seen),
      );
    },
    { rootMargin: "-40px 0px -140px 0px" },
  );
  for (const node of leaf.querySelectorAll<HTMLElement>(".unit[data-n], [data-end]")) {
    observer.observe(node);
  }
  return observer;
};

export function useParagraphsInView({ leafRef, markdown, setAtEnd, setVisible }: InViewDesk) {
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the DOM, not state: which paragraphs are in view is read from the page, again when the text changes.
  useEffect(() => {
    const leaf = leafRef.current;
    if (leaf === null) return undefined;
    const observer = watchParagraphs(leaf, { setAtEnd, setVisible });
    return () => observer.disconnect();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the paragraphs are observed again when the text changes.
  }, [markdown, leafRef, setAtEnd, setVisible]);
}

export function useOpenAtPlace(focus: number | null, readingPlace: number | null) {
  const opened = useRef(false);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the DOM, once: the text opens where the reader left off.
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const at = focus ?? readingPlace;
    if (at === null || at <= 1) return;
    document.getElementById(`p-${at}`)?.scrollIntoView({ block: "start" });
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- once, at opening; the place moves as the reader scrolls.
  }, []);
}

export interface PassageWork {
  readonly asked: PassageState["asked"];
  readonly understood: boolean;
  readonly point: PassageState["point"];
  readonly working: boolean;
}

export function PassageActions({
  margin,
  work,
  onClaim,
}: {
  readonly margin: {
    readonly passage: ArticlePassage;
    readonly probe: Session | null;
    readonly ownerOf: (question: number) => string | null;
    readonly ready: boolean;
    readonly canGoDeeper: boolean;
    readonly onDeeper: () => void;
    readonly onOpen: (id: string) => void;
  };
  readonly work: PassageWork;
  readonly onClaim: () => void;
}) {
  const t = useT();
  const { probe, ownerOf, passage, ready, canGoDeeper, onDeeper, onOpen } = margin;
  const { asked, understood, point } = work;
  const open = probe === null ? null : openQuestion(probe.entries);
  const openOwner = open === null ? null : ownerOf(open.number);
  const openElsewhere = openOwner !== null && openOwner !== passage.id;
  return (
    <>
      {asked.length === 0 ? <p className="field__hint">{t.reader.margin.goDeeperHint}</p> : null}
      {!ready && asked.length === 0 ? (
        <NeedsChatGpt title={t.probe.needsChatGpt} body={t.session.needsChatGptBody} />
      ) : null}
      {openElsewhere && open !== null ? (
        <p className="margin__elsewhere">
          {t.reader.margin.otherOpen(open.number)}{" "}
          <button type="button" className="link-button" onClick={() => onOpen(openOwner)}>
            {t.reader.margin.openThat}
          </button>
        </p>
      ) : null}
      <div className="button-row margin__actions">
        {asked.length === 0 || understood ? (
          <button
            type="button"
            className="button button--primary"
            disabled={!canGoDeeper}
            aria-keyshortcuts="D"
            onClick={onDeeper}
          >
            {t.reader.margin.goDeeper}
            <kbd className="key" aria-hidden="true">
              {t.reader.deeperKey}
            </kbd>
          </button>
        ) : null}
        {point === null ? (
          <button type="button" className="button" onClick={onClaim}>
            {t.reader.margin.makePoint}
          </button>
        ) : null}
      </div>
    </>
  );
}
