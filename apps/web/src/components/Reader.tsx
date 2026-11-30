import { useAtom, useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  type Article,
  type ArticlePassage,
  openQuestion,
  parseArticle,
  type Session,
  type Source,
} from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { ArrowLeft } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { articleAtom, markPassageAtom, setPlaceAtom, unsavedWordsAtom } from "../state/vault.ts";
import {
  extractionSessionAtom,
  goDeeperAtom,
  probeSessionAtom,
  SESSION_KEYS,
  noSessionAtom,
  sessionAtom,
} from "../state/sessions.ts";
import { ArticleText, type PassageLook } from "./ArticleText.tsx";
import { passageKey, passageStates, type States, toneOf } from "./readerState.ts";
import { textLanguage } from "../domain/textLanguage.ts";
import { Notebook, PassageMargin } from "./ReaderMargin.tsx";
import { Contents, DoneReading, LessonNav } from "./ReaderParts.tsx";
import {
  MarkBar,
  NOTES,
  ReaderFootBar,
  type ReaderNotice,
  type Selected,
  useOpenAtPlace,
  useParagraphsInView,
  useReaderKeys,
  useSelectionReading,
} from "./ReaderBars.tsx";
import { pointsOf, useChatGptReady } from "./Session.tsx";
import { StepBar } from "./StepBar.tsx";
import { Notice, Page, SkeletonPanel, StorageProblem } from "./ui.tsx";

export function Reader({
  source,
  sub,
  focus,
}: {
  readonly source: Source;
  readonly sub: ReactNode;
  readonly focus: number | null;
}) {
  const t = useT();
  const result = useAtomValue(articleAtom(source.id));
  const refresh = useAtomRefresh(articleAtom(source.id));
  return AsyncResult.matchWithError(result, {
    onInitial: () => (
      <Page title={source.title} sub={sub}>
        <SkeletonPanel />
      </Page>
    ),
    onError: (error) => (
      <Page title={source.title} sub={sub}>
        {error._tag === "PassageRefused" ? (
          <Notice tone="warning" title={t.reader.noText}>
            <p>{t.source.fileName(`Articles/${source.id}`)}</p>
          </Notice>
        ) : (
          <StorageProblem onRetry={refresh} />
        )}
      </Page>
    ),
    onDefect: () => (
      <Page title={source.title} sub={sub}>
        <StorageProblem onRetry={refresh} />
      </Page>
    ),
    onSuccess: ({ value }) => (
      <ReaderView source={source} sub={sub} focus={focus} initial={value.markdown} />
    ),
  });
}

const sessionIdOf = (found: AsyncResult.AsyncResult<Session | null, unknown>): string | null =>
  AsyncResult.getOrElse(
    AsyncResult.map(found, (session) => session?.id ?? null),
    () => null,
  );

const topOf = (visible: ReadonlySet<number>, atEnd: boolean): number | null => {
  if (visible.size === 0) return null;
  return atEnd ? Math.max(...visible) : Math.min(...visible);
};

function useReaderDesk(initial: string) {
  const [markdown, setMarkdown] = useState(initial);
  const [current, setCurrent] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [notice, setNotice] = useState<ReaderNotice | null>(null);
  const [unsaved, setUnsaved] = useAtom(unsavedWordsAtom);
  const [atEnd, setAtEnd] = useState(false);
  const [visible, setVisible] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const columnRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLElement>(null);
  const say = (text: string | null) => setNotice(text === null ? null : { text, reopen: null });
  return {
    markdown,
    setMarkdown,
    current,
    setCurrent,
    selected,
    setSelected,
    notice,
    setNotice,
    unsaved,
    setUnsaved,
    atEnd,
    setAtEnd,
    visible,
    setVisible,
    busy,
    setBusy,
    columnRef,
    leafRef,
    say,
  };
}

type ReaderDesk = ReturnType<typeof useReaderDesk>;

function useReadingSessions(sourceId: string) {
  const probeId = sessionIdOf(useAtomValue(probeSessionAtom(sourceId)));
  const probe = AsyncResult.getOrElse(
    useAtomValue(probeId === null ? noSessionAtom : sessionAtom(probeId)),
    () => null,
  );
  const extraction = AsyncResult.getOrElse(
    useAtomValue(extractionSessionAtom(sourceId)),
    () => null,
  );
  return { probe, extraction };
}

const questionOwner = (article: Article, states: States, question: number) =>
  article.passages.find(
    (passage) => states.get(passage.id)?.asked.some((asked) => asked.number === question) === true,
  )?.id ?? null;

const mayGoDeeper = (
  passage: ArticlePassage,
  {
    states,
    probe,
    ready,
    ownerOf,
  }: {
    readonly states: States;
    readonly probe: Session | null;
    readonly ready: boolean;
    readonly ownerOf: (question: number) => string | null;
  },
) => {
  const state = states.get(passage.id);
  const open = probe === null ? null : openQuestion(probe.entries);
  const owner = open === null ? null : ownerOf(open.number);
  return (
    ready &&
    probe?.working !== true &&
    (open === null || owner === passage.id) &&
    ((state?.asked.length ?? 0) === 0 || state?.understood === true)
  );
};

interface ReaderTools {
  readonly source: Source;
  readonly article: Article;
  readonly states: States;
  readonly probe: Session | null;
  readonly desk: ReaderDesk;
  readonly t: Messages;
}

function useReaderActions({ source, article, states, probe, desk, t }: ReaderTools) {
  const { selected, busy, setBusy, setSelected, setMarkdown, setCurrent, say } = desk;
  const mark = useAtomSet(markPassageAtom, { mode: "promiseExit" });
  const goDeeper = useAtomSet(goDeeperAtom, { mode: "promiseExit" });
  const setPlace = useAtomSet(setPlaceAtom, { mode: "promiseExit" });
  const ready = useChatGptReady();
  const ownerOf = (question: number) => questionOwner(article, states, question);
  const canGoDeeper = (passage: ArticlePassage) =>
    mayGoDeeper(passage, { states, probe, ready, ownerOf });

  const deeper = async (passage: string, open = true) => {
    const target = open ? article.passages.find((other) => other.id === passage) : undefined;
    if (target !== undefined) setCurrent(passageKey(target));
    if (!ready) return;
    const exit = await goDeeper({
      payload: { source: source.id, passage },
      reactivityKeys: SESSION_KEYS.sessions,
    });
    if (Exit.isSuccess(exit)) return;
    say(deeperProblem(exit, t));
  };

  const markSelected = async (thenDeeper: boolean) => {
    if (selected === null || busy) return;
    setBusy(true);
    const exit = await mark({
      payload: { id: source.id, paragraph: selected.n, start: selected.start, end: selected.end },
    });
    setBusy(false);
    if (Exit.isSuccess(exit)) {
      window.getSelection()?.removeAllRanges();
      setSelected(null);
      say(null);
      setMarkdown(exit.value.markdown);
      const after = parseArticle(exit.value.markdown).passages;
      const made = after.find((passage) => passage.id === exit.value.passage);
      if (made !== undefined) {
        setCurrent(passageKey(made));
        if (thenDeeper) void deeper(made.id, false);
      }
    } else {
      say(markProblem(exit, t));
    }
  };
  return { mark, goDeeper, setPlace, ready, ownerOf, canGoDeeper, deeper, markSelected };
}

type ReaderActions = ReturnType<typeof useReaderActions>;

const deeperProblem = (
  exit: Awaited<ReturnType<ReaderActions["goDeeper"]>>,
  t: Messages,
): string => {
  const error = Exit.findErrorOption(exit);
  if (error._tag === "None") return t.errors.storage;
  if (error.value._tag === "PassageRefused") return t.reader.refused[error.value.reason];
  if (error.value._tag === "SessionBusy") return t.reader.busy;
  return t.errors.storage;
};

const markProblem = (exit: Awaited<ReturnType<ReaderActions["mark"]>>, t: Messages): string => {
  const reason = Exit.findErrorOption(exit);
  return reason._tag === "Some" && reason.value._tag === "PassageRefused"
    ? t.reader.refused[reason.value.reason]
    : t.errors.storage;
};

function useReadingPlace(source: Source, top: number | null, setPlace: ReaderActions["setPlace"]) {
  const placeRef = useRef(source.readingPlace);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a timer, not state: the place is written to the Source file once scrolling settles.
  useEffect(() => {
    if (top === null || top === placeRef.current) return undefined;
    const timer = window.setTimeout(() => {
      placeRef.current = top;
      void setPlace({ payload: { id: source.id, place: top } });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [top, source.id, setPlace]);
}

type ReaderViewProps = {
  readonly source: Source;
  readonly sub: ReactNode;
  readonly focus: number | null;
  readonly initial: string;
};

function ReaderView({ source, sub, focus, initial }: ReaderViewProps) {
  const t = useT();
  const desk = useReaderDesk(initial);
  const { markdown, current: currentKey, visible, atEnd, columnRef, setCurrent } = desk;
  const { probe, extraction } = useReadingSessions(source.id);
  const article = parseArticle(markdown);
  const states = passageStates(article.passages, probe, pointsOf(extraction?.entries ?? []));
  const actions = useReaderActions({ source, article, states, probe, desk, t });
  const current = article.passages.find((passage) => passageKey(passage) === currentKey) ?? null;
  const top = topOf(visible, atEnd);
  useReadingPlace(source, top, actions.setPlace);
  useParagraphsInView(desk);
  useOpenAtPlace(focus, source.readingPlace);
  const readSelection = useSelectionReading(desk, t);
  useReaderKeys(desk, { ...actions, current });

  const openPassage = (id: string) => {
    const target = article.passages.find((passage) => passage.id === id);
    setCurrent(target === undefined ? null : passageKey(target));
    const [n] = id.split(".");
    document.getElementById(`p-${n}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const parts = { source, article, states, current, desk, onOpen: openPassage };

  return (
    <Page title={source.title} sub={sub} fill flush actions={<LessonNav source={source} />}>
      <div className="reader">
        <ReaderBand source={source} article={article} top={top} />
        <div className="reader__desk">
          <Contents
            article={article}
            sections={article.sections.filter((section) => section.level <= 3)}
            top={top}
            title={source.title}
          />
          <div className="reader__column">
            <div className="reader__scroll" ref={columnRef}>
              <ReaderLeaf {...parts} readSelection={readSelection} actions={actions} />
            </div>
            <ReaderFootBar {...parts} />
          </div>
          <ReaderMarginAside {...parts} probe={probe} actions={actions} />
        </div>
      </div>
    </Page>
  );
}

interface ReaderParts {
  readonly source: Source;
  readonly article: Article;
  readonly states: States;
  readonly current: ArticlePassage | null;
  readonly desk: ReaderDesk;
  readonly actions: ReaderActions;
  readonly onOpen: (id: string) => void;
}

function ReaderBand({
  source,
  article,
  top,
}: {
  readonly source: Source;
  readonly article: Article;
  readonly top: number | null;
}) {
  const t = useT();
  return (
    <div className="reader__band">
      <StepBar
        source={source}
        readNote={t.reader.stepNote(article.passages.length, top, article.units.length)}
      />
      <p className="reader__how">
        {t.reader.howTo} <span className="reader__keys">{t.reader.keys}</span>
      </p>
    </div>
  );
}

function ReaderLeaf({
  source,
  article,
  states,
  current,
  desk,
  actions,
  onOpen,
  readSelection,
}: ReaderParts & { readonly readSelection: () => void }) {
  const { leafRef, selected, busy } = desk;
  const { markSelected } = actions;
  const looks = new Map<string, PassageLook>(
    article.passages.map((passage) => [
      passage.id,
      { tone: toneOf(passage, states), current: passage === current },
    ]),
  );
  const placeBar = (bar: HTMLDivElement | null) => {
    const leaf = leafRef.current;
    if (bar === null || leaf === null || selected === null) return;
    const half = bar.offsetWidth / 2;
    const room = leaf.clientWidth;
    bar.style.left = `${Math.min(Math.max(selected.left, half + 8), room - half - 8)}px`;
  };
  return (
    <article
      className="reader__leaf"
      ref={leafRef}
      lang={textLanguage(article)}
      onMouseUp={readSelection}
      onKeyUp={(event) => {
        if (event.shiftKey || event.key.startsWith("Arrow")) readSelection();
      }}
    >
      <ArticleText article={article} looks={looks} onPassage={onOpen} skipTitle={source.title} />
      <span className="reader__end" data-end="" aria-hidden="true" />
      {selected === null ? null : (
        <MarkBar
          selected={selected}
          busy={busy}
          place={placeBar}
          onMark={(thenDeeper) => void markSelected(thenDeeper)}
        />
      )}
      <LeafEnd source={source} article={article} states={states} />
    </article>
  );
}

function LeafEnd({
  source,
  article,
  states,
}: {
  readonly source: Source;
  readonly article: Article;
  readonly states: States;
}) {
  const t = useT();
  if (source.readingStep === "read") {
    const deeperCount = article.passages.filter(
      (passage) => (states.get(passage.id)?.asked.length ?? 0) > 0,
    ).length;
    const pointCount = article.passages.filter(
      (passage) => states.get(passage.id)?.point != null,
    ).length;
    return (
      <DoneReading
        source={source}
        passages={article.passages.length}
        deeper={deeperCount}
        points={pointCount}
      />
    );
  }
  return (
    <div className="reader__back">
      <Link to="/sources/$sourceId" params={{ sourceId: source.id }} search={{}} className="button">
        <ArrowLeft className="button__icon" aria-hidden="true" />
        {t.reader.backToStep}
      </Link>
    </div>
  );
}

function ReaderMarginAside({
  source,
  article,
  states,
  current,
  desk,
  actions,
  onOpen,
  probe,
}: ReaderParts & { readonly probe: Session | null }) {
  const { unsaved, setUnsaved, setCurrent, setMarkdown } = desk;
  const { ownerOf, canGoDeeper, deeper, ready } = actions;
  const unsavedKey = (key: string) => `${source.id}|${key}`;
  const keep = (key: string, words: string) =>
    setUnsaved((before) => new Map(before).set(unsavedKey(key), words));
  const forget = (key: string) =>
    setUnsaved((before) => {
      if (!before.has(unsavedKey(key))) return before;
      const next = new Map(before);
      next.delete(unsavedKey(key));
      return next;
    });
  return (
    <aside className="reader__margin">
      {current === null ? (
        <Notebook
          source={source}
          passages={article.passages.length}
          pendingNotes={unsaved.get(unsavedKey(NOTES)) ?? null}
          onLost={(words) => keep(NOTES, words)}
          onSaved={() => forget(NOTES)}
        />
      ) : (
        <PassageMargin
          key={passageKey(current)}
          pendingWords={unsaved.get(unsavedKey(passageKey(current))) ?? null}
          canGoDeeper={canGoDeeper(current)}
          onLost={(words) => keep(passageKey(current), words)}
          onSaved={() => forget(passageKey(current))}
          source={source}
          passage={current}
          probe={probe}
          passageState={states.get(current.id)}
          ownerOf={ownerOf}
          ready={ready}
          onClose={() => setCurrent(null)}
          onDeeper={() => void deeper(current.id)}
          onChanged={setMarkdown}
          onRemoved={() => setCurrent(null)}
          onOpen={onOpen}
          article={article}
        />
      )}
    </aside>
  );
}
