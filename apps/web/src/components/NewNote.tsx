import { useAtomSet } from "@effect/atom-react";
import { type FoundPage, type ResearchLink, type Session } from "@glose/contracts";
import { useBlocker } from "@tanstack/react-router";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { Check } from "lucide-react";
import { type Ref, type SyntheticEvent, useId, useRef, useState } from "react";

import {
  citedNumbers,
  footnotesFor,
  insertMarker,
  type KeptQuote,
  keptQuotes,
  pagesOf,
  proposedLinksOf,
} from "../graph/newNote.ts";
import { useT } from "../i18n/I18n.tsx";
import { CARD_KEYS } from "../state/cards.ts";
import { KEYS } from "../state/vault.ts";
import { createNoteAtom } from "../state/research.ts";
import { NoteFoot, type Problem, RestsOn, TitleField } from "./NewNoteParts.tsx";
import { Panel } from "./ui.tsx";

type NewNoteProps = {
  readonly title: string;
  readonly onTitle: (title: string) => void;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly checked: ReadonlySet<string>;
  readonly onCheck: (note: string, on: boolean) => void;
  readonly session: Session | null;
  readonly onClose: () => void;
  readonly onSaved: (id: string) => void | Promise<void>;
};

const useCreateNote = () => useAtomSet(createNoteAtom, { mode: "promiseExit" });

type NoteDraft = {
  readonly title: string;
  readonly text: string;
  readonly session: Session | null;
  readonly source: FoundPage | null;
  readonly quotes: ReadonlyArray<KeptQuote>;
  readonly links: ReadonlyArray<ResearchLink>;
  readonly checked: ReadonlySet<string>;
};

type NoteSaving = {
  readonly create: ReturnType<typeof useCreateNote>;
  readonly setProblem: (problem: Problem | null) => void;
  readonly setBusy: (busy: boolean) => void;
  readonly onSaved: (id: string) => void | Promise<void>;
};

const submitNote = async (draft: NoteDraft, saving: NoteSaving) => {
  const finalTitle = draft.title.trim();
  if (finalTitle === "") {
    saving.setProblem({ kind: "noTitle" });
    return;
  }
  const notes = footnotesFor(draft.text, draft.quotes);
  if (notes.missing.length > 0) {
    saving.setProblem({ kind: "missing", numbers: notes.missing });
    return;
  }
  saving.setProblem(null);
  saving.setBusy(true);
  const exit = await saving.create({
    payload: {
      title: finalTitle,
      text: notes.text,
      session: draft.session?.id ?? null,
      restsOn: draft.source?.id ?? null,
      quotes: notes.quotes,
      links: draft.links.map((link) => link.note).filter((note) => draft.checked.has(note)),
    },
    reactivityKeys: [...KEYS.graph, ...KEYS.passages, ...CARD_KEYS.cards],
  });
  saving.setBusy(false);
  if (Exit.isSuccess(exit)) {
    void saving.onSaved(exit.value);
    return;
  }
  const error = Option.getOrNull(Cause.findErrorOption(exit.cause));
  if (error?._tag === "NoteNameTaken") {
    saving.setProblem({ kind: "taken", name: error.fileName });
    return;
  }
  saving.setProblem(
    error?._tag === "PageRefused" ? { kind: "page", reason: error.reason } : { kind: "failed" },
  );
};

const draftParts = (session: Session | null, restsOn: string | null | undefined) => {
  const pages = session === null ? [] : pagesOf(session.entries);
  const kept = pages.filter((page) => page.state === "kept");
  const quotes = keptQuotes(pages);
  const links = session === null ? [] : proposedLinksOf(session.entries);
  const source =
    restsOn === null ? null : (kept.find((page) => page.id === restsOn) ?? kept[0] ?? null);
  const used = new Set([
    ...(source === null ? [] : [source.id]),
    ...quotes.map((quote) => quote.page),
  ]);
  const becoming = kept.filter((page) => used.has(page.id) && page.source === null).length;
  return { kept, quotes, links, source, becoming };
};

function useCiting(text: string, onText: (text: string) => void) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const cite = (quote: KeptQuote) => {
    const field = textRef.current;
    const at = caret.current ?? text.length;
    const next = insertMarker(text, at, quote.number);
    onText(next.text);
    caret.current = next.caret;
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(next.caret, next.caret);
    });
  };
  const keepCaret = (event: SyntheticEvent<HTMLTextAreaElement>) => {
    caret.current = event.currentTarget.selectionStart;
  };
  return { textRef, cite, keepCaret };
}

function useDiscardGuard(guard: {
  readonly changed: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onKeepWriting: () => void;
}) {
  const { changed, busy, onClose, onKeepWriting } = guard;
  const [discarding, setDiscarding] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) => (changed || busy) && next.pathname !== "/graph",
    enableBeforeUnload: false,
    withResolver: true,
  });
  const asking = discarding || blocker.status === "blocked";
  const discard = () => (blocker.status === "blocked" ? blocker.proceed() : onClose());
  const keepWriting = () => {
    onKeepWriting();
    if (blocker.status === "blocked") blocker.reset();
    setDiscarding(false);
  };
  const cancel = () => (changed ? setDiscarding(true) : onClose());
  return { asking, discard, keepWriting, cancel };
}

function useNoteForm(props: NewNoteProps) {
  const { title, text, session, checked, onSaved } = props;
  const create = useCreateNote();
  const titleId = useId();
  const textId = useId();
  const restsId = useId();
  const errorId = useId();
  const citing = useCiting(text, props.onText);
  const refocusCancel = useRef(false);
  const [restsOn, setRestsOn] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const parts = draftParts(session, restsOn);
  const changed = title.trim() !== "" || text.trim() !== "" || parts.kept.length > 0;
  const guard = useDiscardGuard({
    changed,
    busy,
    onClose: props.onClose,
    onKeepWriting: () => {
      refocusCancel.current = true;
    },
  });
  const refocus = (button: HTMLButtonElement | null) => {
    if (button === null || !refocusCancel.current) return;
    refocusCancel.current = false;
    button.focus();
  };
  const { source, quotes, links } = parts;
  const draft = { title, text, session, source, quotes, links, checked };
  const submit = () => submitNote(draft, { create, setProblem, setBusy, onSaved });
  const ids = { title: titleId, text: textId, rests: restsId, error: errorId };
  return { ids, citing, setRestsOn, busy, problem, setProblem, parts, guard, refocus, submit };
}

export function NewNote(props: NewNoteProps) {
  const { title, text, checked } = props;
  const t = useT();
  const form = useNoteForm(props);
  const { ids, citing, busy, problem, parts, guard } = form;
  const { textRef } = citing;
  const cited = new Set(citedNumbers(text));

  return (
    <Panel title={t.newNote.title} initial="accent" meta={t.newNote.meta}>
      <form
        className="note-leaf"
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || busy) return;
          event.preventDefault();
          if (guard.asking) guard.keepWriting();
          else guard.cancel();
        }}
      >
        <div className="note-leaf__top">
          <TitleField
            id={ids.title}
            errorId={ids.error}
            title={title}
            busy={busy}
            problem={problem}
            onTitle={props.onTitle}
            onProblem={form.setProblem}
          />
          <RestsOn
            id={ids.rests}
            busy={busy}
            kept={parts.kept}
            source={parts.source}
            onChoose={(id) => form.setRestsOn(id)}
          />
        </div>
        <WordsField
          ref={textRef}
          id={ids.text}
          text={text}
          busy={busy}
          onText={props.onText}
          onSelect={citing.keepCaret}
        />
        <Apparatus quotes={parts.quotes} cited={cited} busy={busy} onCite={citing.cite} />
        {parts.links.length === 0 ? null : (
          <LinkChoices links={parts.links} checked={checked} busy={busy} onCheck={props.onCheck} />
        )}
        <NoteFoot
          asking={guard.asking}
          busy={busy}
          becoming={parts.becoming}
          problem={problem}
          errorId={ids.error}
          onDiscard={guard.discard}
          onKeepWriting={guard.keepWriting}
          onCancel={guard.cancel}
          cancelRef={form.refocus}
        />
      </form>
    </Panel>
  );
}

function WordsField({
  ref,
  id,
  text,
  busy,
  onText,
  onSelect,
}: {
  readonly ref: Ref<HTMLTextAreaElement>;
  readonly id: string;
  readonly text: string;
  readonly busy: boolean;
  readonly onText: (text: string) => void;
  readonly onSelect: (event: SyntheticEvent<HTMLTextAreaElement>) => void;
}) {
  const t = useT();
  return (
    <div className="note-leaf__text">
      <label className="field__label" htmlFor={id}>
        {t.newNote.textLabel}
      </label>
      <textarea
        ref={ref}
        id={id}
        className="textarea note-leaf__words"
        value={text}
        placeholder={t.newNote.textPlaceholder}
        readOnly={busy}
        onChange={(event) => onText(event.target.value)}
        onSelect={onSelect}
        spellCheck
      />
    </div>
  );
}

export function Apparatus({
  quotes,
  cited,
  busy,
  onCite,
}: {
  readonly quotes: ReadonlyArray<KeptQuote>;
  readonly cited: ReadonlySet<number>;
  readonly busy: boolean;
  readonly onCite: (quote: KeptQuote) => void;
}) {
  const t = useT();
  const headId = useId();
  return (
    <section className="note-leaf__apparatus" aria-labelledby={headId}>
      <h3 className="note-leaf__head" id={headId}>
        {t.newNote.quotes}
        {quotes.length === 0 ? null : (
          <span className="note-leaf__head-count"> · {quotes.length}</span>
        )}
      </h3>
      {quotes.length === 0 ? (
        <p className="note-leaf__hint">{t.newNote.quotesEmpty}</p>
      ) : (
        <ol className="note-leaf__quotes">
          {quotes.map((quote) => (
            <li
              key={quote.number}
              className="note-leaf__quote"
              data-cited={cited.has(quote.number) || undefined}
            >
              <button
                type="button"
                className="note-leaf__cite"
                aria-label={t.newNote.cite(quote.number)}
                title={t.newNote.cite(quote.number)}
                onMouseDown={(event) => event.preventDefault()}
                disabled={busy}
                onClick={() => onCite(quote)}
              >
                {quote.number}
              </button>
              <p className="note-leaf__quote-text">
                “{quote.text}”{" "}
                <span className="note-leaf__quote-from">
                  {quote.pageTitle} · {t.newNote.paragraph(quote.paragraph)}
                </span>
              </p>
              <span className="note-leaf__check" title={t.newNote.wordForWordHint}>
                <Check className="note-leaf__check-icon" aria-hidden="true" />
                {cited.has(quote.number) ? t.newNote.citedIn(quote.number) : t.newNote.wordForWord}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function LinkChoices({
  links,
  checked,
  busy,
  onCheck,
}: {
  readonly links: ReadonlyArray<ResearchLink>;
  readonly checked: ReadonlySet<string>;
  readonly busy: boolean;
  readonly onCheck: (note: string, on: boolean) => void;
}) {
  const t = useT();
  return (
    <fieldset className="note-leaf__links">
      <legend className="note-leaf__head">{t.newNote.links}</legend>
      <p className="note-leaf__hint">{t.newNote.linksHint}</p>
      <ul className="note-leaf__link-list">
        {links.map((link) => (
          <li key={link.note}>
            <label className="note-leaf__link">
              <input
                type="checkbox"
                checked={checked.has(link.note)}
                disabled={busy}
                onChange={(event) => onCheck(link.note, event.target.checked)}
              />
              <span className="note-leaf__link-name">{link.note}</span>
              <span className="note-leaf__link-why">{link.why}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
