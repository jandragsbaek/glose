import { useAtomSet } from "@effect/atom-react";
import type { BookPassage, Source } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { TriangleAlert } from "lucide-react";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";

import {
  furthestPage,
  hasBrokenLines,
  joinLines,
  keptBefore,
  pastedLocation,
} from "../domain/passages.ts";
import { useT } from "../i18n/I18n.tsx";
import { createPassageAtom } from "../state/passages.ts";
import { IS_MAC } from "./Session.tsx";

const draftKey = (source: string) => `glose.passage-draft.${source}`;

const readDraft = (source: string): string => {
  try {
    return window.localStorage.getItem(draftKey(source)) ?? "";
  } catch {
    return "";
  }
};

export const forgetPassageDraft = (source: string) => writeDraft(source, "");

const writeDraft = (source: string, words: string) => {
  try {
    if (words === "") window.localStorage.removeItem(draftKey(source));
    else window.localStorage.setItem(draftKey(source), words);
    return true;
  } catch {
    return false;
  }
};

type Messages = ReturnType<typeof useT>;
type Pasted = "location" | "lines" | null;

const pastedKind = (text: string): Pasted => {
  if (pastedLocation(text) !== null) return "location";
  return hasBrokenLines(text) ? "lines" : null;
};

const carriedNote = (t: Messages, capture: Capture, last: string | null) => {
  if (capture.carried && capture.page.trim() !== "") return t.passages.capture.carried;
  return capture.page === "" && last !== null
    ? t.passages.capture.lastTime(t.passages.page(last))
    : null;
};

function useCapture(source: Source, wordsRef: RefObject<HTMLTextAreaElement | null>) {
  const [page, setPage] = useState("");
  const [carried, setCarried] = useState(false);
  const [words, setWordsState] = useState(() => readDraft(source.id));
  const [mine, setMine] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pasted, setPasted] = useState<Pasted>(null);
  const create = useAtomSet(createPassageAtom, { mode: "promiseExit" });

  const setWords = (value: string) => {
    setWordsState(value);
    writeDraft(source.id, value);
  };

  const keep = async () => {
    if (busy || words.trim() === "") return;
    const kept = { words, mine };
    setBusy(true);
    const exit = await create({
      source: source.id,
      page: page.trim() === "" ? null : page.trim(),
      words: words.trim(),
      yourWords: mine.trim(),
    });
    setBusy(false);
    setFailed(Exit.isFailure(exit));
    if (Exit.isFailure(exit)) return;
    setWordsState((now) => {
      const left = now === kept.words ? "" : now;
      writeDraft(source.id, left);
      return left;
    });
    setMine((now) => (now === kept.mine ? "" : now));
    setPasted(null);
    setCarried(page.trim() !== "");
    wordsRef.current?.focus();
  };

  return {
    page,
    setPage,
    carried,
    setCarried,
    words,
    setWords,
    mine,
    setMine,
    busy,
    failed,
    pasted,
    setPasted,
    keep,
  };
}

type Capture = ReturnType<typeof useCapture>;

export function PassageCapture({
  source,
  passages,
}: {
  readonly source: Source;
  readonly passages: ReadonlyArray<BookPassage>;
}) {
  const t = useT();
  const pageId = useId();
  const wordsId = useId();
  const mineId = useId();
  const hintId = useId();
  const wordsRef = useRef<HTMLTextAreaElement>(null);
  const capture = useCapture(source, wordsRef);

  const onKeys = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (IS_MAC ? event.metaKey : event.ctrlKey)) {
      event.preventDefault();
      void capture.keep();
    }
  };

  return (
    <section className="capture" aria-labelledby={hintId} onKeyDown={onKeys}>
      <h2 className="capture__title" id={hintId}>
        {t.passages.capture.title}
      </h2>
      <div className="capture__grid">
        <PageField id={pageId} capture={capture} passages={passages} />
        <label className="sr-only" htmlFor={wordsId}>
          {t.passages.capture.words}
        </label>
        <textarea
          ref={wordsRef}
          id={wordsId}
          className="textarea capture__words"
          placeholder={t.passages.capture.words}
          title={t.passages.capture.wordsHint}
          value={capture.words}
          autoFocus
          onPaste={(event: ClipboardEvent<HTMLTextAreaElement>) =>
            capture.setPasted(pastedKind(event.clipboardData.getData("text")))
          }
          onChange={(event) => capture.setWords(event.target.value)}
          spellCheck={false}
        />
        <KeepButton capture={capture} />
        <label className="sr-only" htmlFor={mineId}>
          {t.passages.capture.yourWords}
        </label>
        <input
          id={mineId}
          className="capture__mine"
          placeholder={t.passages.capture.yourWords}
          value={capture.mine}
          onChange={(event) => capture.setMine(event.target.value)}
          spellCheck
        />
        <p className="capture__line" role="status">
          <CaptureLine capture={capture} passages={passages} />
        </p>
      </div>
    </section>
  );
}

function PageField({
  id,
  capture,
  passages,
}: {
  readonly id: string;
  readonly capture: Capture;
  readonly passages: ReadonlyArray<BookPassage>;
}) {
  const t = useT();
  return (
    <label className="capture__page" htmlFor={id}>
      <span className="sr-only">{t.passages.capture.page}</span>
      <input
        id={id}
        className="input capture__page-input"
        value={capture.page}
        placeholder={t.passages.capture.page}
        title={t.passages.capture.pageHint}
        onChange={(event) => {
          capture.setPage(event.target.value);
          capture.setCarried(false);
        }}
      />
      <span className="capture__carried">{carriedNote(t, capture, furthestPage(passages))}</span>
    </label>
  );
}

function KeepButton({ capture }: { readonly capture: Capture }) {
  const t = useT();
  return (
    <button
      type="button"
      className="button button--primary capture__keep"
      disabled={capture.busy || capture.words.trim() === ""}
      aria-keyshortcuts={IS_MAC ? "Meta+Enter" : "Control+Enter"}
      onClick={() => void capture.keep()}
    >
      {capture.busy ? t.passages.capture.keeping : t.passages.capture.keep}
      <kbd className="key" aria-hidden="true">
        {IS_MAC ? "⌘↵" : "Ctrl ↵"}
      </kbd>
    </button>
  );
}

function CaptureWarn({ children }: { readonly children: string }) {
  return (
    <span className="capture__warn">
      <TriangleAlert className="capture__icon" aria-hidden="true" />
      {children}
    </span>
  );
}

function CaptureLine({
  capture,
  passages,
}: {
  readonly capture: Capture;
  readonly passages: ReadonlyArray<BookPassage>;
}) {
  const t = useT();
  const { words } = capture;
  const before = keptBefore(passages, words);
  const location = capture.pasted === "location" ? pastedLocation(words) : null;
  if (capture.failed) return <CaptureWarn>{t.passages.failed}</CaptureWarn>;
  if (location !== null) {
    const takePage = () => {
      capture.setPage(location.location);
      capture.setCarried(false);
      capture.setWords(location.words);
      capture.setPasted(null);
    };
    return (
      <span className="capture__offer">
        {t.passages.capture.pasteNamed(location.location)}{" "}
        <button type="button" className="link-button" onClick={takePage}>
          {t.passages.capture.asPage(location.location)}
        </button>
      </span>
    );
  }
  if (capture.pasted === "lines" && hasBrokenLines(words)) {
    const join = () => {
      capture.setWords(joinLines(words));
      capture.setPasted(null);
    };
    return (
      <span className="capture__offer">
        {t.passages.capture.broken}{" "}
        <button type="button" className="link-button" onClick={join}>
          {t.passages.capture.joinLines}
        </button>
      </span>
    );
  }
  if (before !== null) {
    return <CaptureWarn>{t.passages.capture.again(before.created ?? "")}</CaptureWarn>;
  }
  return words === "" ? null : t.passages.capture.draft;
}
