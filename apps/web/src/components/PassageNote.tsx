import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { type Point, type PointPassage, type Session } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type FormEvent, useId, useState } from "react";

import { wordCount } from "../domain/source.ts";
import { useT } from "../i18n/I18n.tsx";
import {
  dropPointAtom,
  noSessionAtom,
  sendMessageAtom,
  sessionAtom,
  writePointAtom,
} from "../state/sessions.ts";
import { TEXT_KEYS } from "../state/vault.ts";
import { AiText } from "./NoteText.tsx";
import { PassageNoteLinks } from "./PassageNoteLinks.tsx";
import { pointsOf, SessionProblem, useChatGptReady } from "./Session.tsx";
import { Notice } from "./ui.tsx";

export interface PointIds {
  readonly session: string;
  readonly point: string;
}

type SaveProblem = { readonly kind: "taken"; readonly name: string } | { readonly kind: "failed" };

const paragraphCount = (text: string) =>
  text.split(/\n[ \t]*\n/).filter((paragraph) => paragraph.trim() !== "").length;

export function useDeskSession(ids: PointIds | null): {
  readonly session: Session | null;
  readonly point: Point | null;
} {
  const result = useAtomValue(ids === null ? noSessionAtom : sessionAtom(ids.session));
  const session = AsyncResult.getOrElse(result, () => null);
  const point =
    ids === null || session === null
      ? null
      : (pointsOf(session.entries).find((other) => other.id === ids.point) ?? null);
  return { session, point };
}

type Messages = ReturnType<typeof useT>;
type Asked = "draft" | "links";

type PassageNoteProps = {
  readonly cites: ReadonlyArray<PointPassage>;
  readonly ids: PointIds | null;
  readonly session: Session | null;
  readonly point: Point | null;
  readonly ensure: (title: string) => Promise<PointIds | null>;
  readonly onSaved: (note: string) => void;
  readonly onClose?: () => void;
  readonly closeLabel?: string;
};

function useNoteState(cites: ReadonlyArray<PointPassage>, point: Point | null) {
  const [title, setTitle] = useState(point?.title ?? "");
  const [text, setText] = useState("");
  const [aiText, setAiText] = useState(false);
  const [page, setPage] = useState(
    cites.length === 1 ? (cites[0]?.page ?? "") : (point?.page ?? ""),
  );
  const [added, setAdded] = useState<ReadonlyArray<string>>([]);
  const [dropped, setDropped] = useState<ReadonlyArray<string>>([]);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [needsTitle, setNeedsTitle] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [discarding, setDiscarding] = useState(false);
  return {
    title,
    setTitle,
    text,
    setText,
    aiText,
    setAiText,
    page,
    setPage,
    added,
    setAdded,
    dropped,
    setDropped,
    busy,
    setBusy,
    asked,
    setAsked,
    needsTitle,
    setNeedsTitle,
    problem,
    setProblem,
    discarding,
    setDiscarding,
  };
}

type NoteState = ReturnType<typeof useNoteState>;

const canSaveNote = (note: NoteState) =>
  !note.busy && note.title.trim() !== "" && note.text.trim() !== "";

function useNoteSave(note: NoteState, props: PassageNoteProps) {
  const { ensure, onSaved } = props;
  const write = useAtomSet(writePointAtom, { mode: "promiseExit" });
  return async (event: FormEvent) => {
    event.preventDefault();
    if (!canSaveNote(note)) return;
    note.setBusy(true);
    const made = await ensure(note.title.trim());
    if (made === null) {
      note.setBusy(false);
      note.setProblem({ kind: "failed" });
      return;
    }
    const exit = await write({
      payload: {
        id: made.session,
        point: made.point,
        title: note.title.trim(),
        text: note.text,
        aiText: note.aiText,
        page: note.page.trim() === "" ? null : note.page.trim(),
        links: note.added,
      },
      reactivityKeys: TEXT_KEYS,
    });
    note.setBusy(false);
    if (Exit.isSuccess(exit)) {
      onSaved(exit.value);
      return;
    }
    const error = Cause.findErrorOption(exit.cause);
    note.setProblem(
      Option.isSome(error) && error.value._tag === "NoteNameTaken"
        ? { kind: "taken", name: error.value.fileName }
        : { kind: "failed" },
    );
  };
}

function useNoteActions(note: NoteState, props: PassageNoteProps, t: Messages) {
  const { ids, ensure, onClose } = props;
  const send = useAtomSet(sendMessageAtom, { mode: "promiseExit" });
  const drop = useAtomSet(dropPointAtom, { mode: "promiseExit" });

  const ask = async (what: Asked) => {
    if (note.title.trim() === "") {
      note.setNeedsTitle(true);
      return;
    }
    note.setNeedsTitle(false);
    note.setBusy(true);
    const made = await ensure(note.title.trim());
    note.setBusy(false);
    if (made === null) {
      note.setProblem({ kind: "failed" });
      return;
    }
    note.setAsked(what);
    void send({
      payload: {
        id: made.session,
        text: what === "draft" ? t.extraction.draftRequest : t.passages.desk.linksRequest,
        about: made.point,
      },
    });
  };

  const close = () => {
    if (onClose === undefined) return;
    const unsaved = note.text.trim() !== "" || (note.title.trim() !== "" && ids === null);
    if (!note.discarding && unsaved) {
      note.setDiscarding(true);
      return;
    }
    if (ids !== null) void drop({ payload: { id: ids.session, point: ids.point } });
    onClose();
  };

  return { ask, close };
}

export function PassageNote(props: PassageNoteProps) {
  const { cites, ids, session, point } = props;
  const t = useT();
  const titleId = useId();
  const textId = useId();
  const pageId = useId();
  const ready = useChatGptReady();
  const note = useNoteState(cites, point);
  const save = useNoteSave(note, props);
  const act = useNoteActions(note, props, t);
  const blocked = !ready || session?.working === true || note.busy;

  return (
    <form className="passage-note" onSubmit={(event) => void save(event)}>
      <ol className="passage-note__cites">
        {cites.map((cite, index) => (
          <li key={cite.id} className="passage-note__cite">
            <span className="passage-note__n">
              [{index + 1}] {cite.page === null ? null : t.passages.page(cite.page)}
            </span>
            <q>{cite.words}</q>
          </li>
        ))}
      </ol>
      <div className="passage-note__write">
        <NoteOwn
          fieldIds={{ title: titleId, text: textId, page: pageId }}
          note={note}
          aiTitle={point?.aiTitle === true}
          autoFocus={ids === null}
        />
        <aside className="passage-note__aside" aria-live="polite">
          <NoteDraft
            note={note}
            draft={point?.draft ?? null}
            working={session?.working === true}
            blocked={blocked}
            onAsk={() => void act.ask("draft")}
          />
          {note.needsTitle ? <p className="field__hint">{t.passages.desk.needsTitle}</p> : null}
          {ready ? null : <p className="field__hint">{t.passages.desk.needsChatGpt}</p>}
        </aside>
      </div>
      <PassageNoteLinks
        chosen={note}
        point={point}
        finding={session?.working === true && note.asked === "links"}
        blocked={blocked}
        onAsk={() => void act.ask("links")}
      />
      {session === null ? null : <SessionProblem session={session} />}
      {note.problem === null ? null : (
        <Notice tone="error">
          <p>
            {note.problem.kind === "taken"
              ? t.extraction.nameTaken(note.problem.name)
              : t.extraction.saveFailed}
          </p>
        </Notice>
      )}
      <NoteFoot
        note={note}
        onClose={props.onClose}
        closeLabel={props.closeLabel}
        close={act.close}
      />
    </form>
  );
}

function NoteOwn({
  fieldIds,
  note,
  aiTitle,
  autoFocus,
}: {
  readonly fieldIds: { readonly title: string; readonly text: string; readonly page: string };
  readonly note: NoteState;
  readonly aiTitle: boolean;
  readonly autoFocus: boolean;
}) {
  const t = useT();
  return (
    <div className="passage-note__own">
      <label className="sr-only" htmlFor={fieldIds.title}>
        {t.passages.desk.titleLabel}
      </label>
      {aiTitle ? <AiText scope="title">{null}</AiText> : null}
      <input
        id={fieldIds.title}
        className="write__title passage-note__title"
        placeholder={t.passages.desk.titlePlaceholder}
        value={note.title}
        autoFocus={autoFocus}
        onChange={(event) => {
          note.setTitle(event.target.value);
          note.setNeedsTitle(false);
        }}
        spellCheck
      />
      <label className="field__label" htmlFor={fieldIds.text}>
        {t.passages.desk.text}
      </label>
      <AiText
        scope="paragraphs"
        count={paragraphCount(note.text)}
        marked={note.aiText}
        note={t.extraction.draftMarked}
        action={
          <button
            type="button"
            className="button button--quiet button--small"
            title={t.extraction.rewroteHint}
            onClick={() => note.setAiText(false)}
          >
            {t.extraction.rewrote}
          </button>
        }
      >
        <textarea
          id={fieldIds.text}
          className="textarea write__text passage-note__text"
          placeholder={t.passages.desk.textPlaceholder}
          value={note.text}
          onChange={(event) => {
            note.setText(event.target.value);
            if (event.target.value.trim() === "") note.setAiText(false);
          }}
          spellCheck
        />
      </AiText>
      <NotePageRow id={fieldIds.page} note={note} />
    </div>
  );
}

function NotePageRow({ id, note }: { readonly id: string; readonly note: NoteState }) {
  const t = useT();
  return (
    <div className="write__row">
      <label className="write__page" htmlFor={id}>
        {t.passages.desk.page}
        <input
          id={id}
          className="input"
          value={note.page}
          onChange={(event) => note.setPage(event.target.value)}
        />
      </label>
      <span className="write__words">{t.steps.words(wordCount(note.text))}</span>
    </div>
  );
}

function NoteDraft({
  note,
  draft,
  working,
  blocked,
  onAsk,
}: {
  readonly note: NoteState;
  readonly draft: string | null;
  readonly working: boolean;
  readonly blocked: boolean;
  readonly onAsk: () => void;
}) {
  const t = useT();
  if (draft === null) {
    return (
      <>
        <button type="button" className="button" disabled={blocked} onClick={onAsk}>
          {t.passages.desk.askDraft}
        </button>
        {working && note.asked === "draft" ? (
          <p className="passage-note__working">{t.passages.desk.drafting}</p>
        ) : null}
      </>
    );
  }
  return (
    <AiText scope="paragraphs" count={paragraphCount(draft)} note={t.passages.desk.draft}>
      <div className="passage-note__draft">
        {draft.split(/\n[ \t]*\n/).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <div className="button-row">
          <button
            type="button"
            className="button button--small"
            onClick={() => {
              note.setText(draft);
              note.setAiText(true);
            }}
          >
            {t.passages.desk.takeIn}
          </button>
          <button
            type="button"
            className="button button--quiet button--small"
            disabled={blocked}
            onClick={onAsk}
          >
            {t.passages.desk.askDraft}
          </button>
        </div>
      </div>
    </AiText>
  );
}

function NoteFoot({
  note,
  onClose,
  closeLabel,
  close,
}: {
  readonly note: NoteState;
  readonly onClose: (() => void) | undefined;
  readonly closeLabel: string | undefined;
  readonly close: () => void;
}) {
  const t = useT();
  return (
    <div className="passage-note__foot">
      {note.discarding ? (
        <>
          <span className="passage-note__ask">{t.passages.desk.discard}</span>
          <button type="button" className="button" onClick={close}>
            {t.passages.desk.discardYes}
          </button>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => note.setDiscarding(false)}
          >
            {t.passages.desk.discardNo}
          </button>
        </>
      ) : (
        <>
          <button type="submit" className="button button--primary" disabled={!canSaveNote(note)}>
            {note.busy ? t.passages.desk.saving : t.passages.desk.save}
          </button>
          {onClose === undefined ? null : (
            <button type="button" className="button button--quiet" onClick={close}>
              {closeLabel ?? t.passages.cancel}
            </button>
          )}
        </>
      )}
    </div>
  );
}
