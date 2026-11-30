import { useAtomSet } from "@effect/atom-react";
import { linkKey, type Point, type Session } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { Check, Link2 } from "lucide-react";
import { type SubmitEvent, useId, useState } from "react";

import { wordCount } from "../domain/source.ts";
import { useT } from "../i18n/I18n.tsx";
import { TEXT_KEYS } from "../state/vault.ts";
import { dropPointAtom, sendMessageAtom, writePointAtom } from "../state/sessions.ts";
import { AiText } from "./NoteText.tsx";
import { elementOf, NoteLink, PointSource } from "./PointRow.tsx";
import { pointNumber } from "./Session.tsx";
import { Notice } from "./ui.tsx";

type SaveProblem = { readonly kind: "taken"; readonly name: string } | { readonly kind: "failed" };

type PointDraft = {
  readonly title: string;
  readonly text: string;
  readonly aiText: boolean;
  readonly page: string;
  readonly added: ReadonlyArray<string>;
};

const usePointText = (point: Point) => {
  const [title, setTitle] = useState(point.title);
  const [text, setText] = useState(point.draft ?? "");
  const [aiText, setAiText] = useState(point.draft !== null);
  const [draftShown, setDraftShown] = useState(point.draft);
  if (point.draft !== draftShown) {
    setDraftShown(point.draft);
    if (point.draft !== null) {
      setText(point.draft);
      setAiText(true);
    }
  }
  const typeText = (next: string) => {
    setText(next);
    if (next.trim() === "") setAiText(false);
  };
  return { title, setTitle, text, typeText, aiText, setAiText };
};

const usePointSave = (session: Session, point: Point, draft: PointDraft) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const write = useAtomSet(writePointAtom, { mode: "promiseExit" });
  const { title, text, aiText, page, added } = draft;
  const canSave = !busy && title.trim() !== "" && text.trim() !== "";

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    const exit = await write({
      payload: {
        id: session.id,
        point: point.id,
        title,
        text,
        aiText,
        page: page.trim() === "" ? null : page.trim(),
        links: added,
      },
      reactivityKeys: TEXT_KEYS,
    });
    setBusy(false);
    if (Exit.isSuccess(exit)) return;
    const error = Exit.isFailure(exit) ? Cause.findErrorOption(exit.cause) : Option.none();
    setProblem(
      Option.isSome(error) && error.value._tag === "NoteNameTaken"
        ? { kind: "taken", name: error.value.fileName }
        : { kind: "failed" },
    );
  };

  return { problem, canSave, save };
};

const usePointActions = (session: Session, point: Point, onAbout: () => void) => {
  const t = useT();
  const drop = useAtomSet(dropPointAtom, { mode: "promiseExit" });
  const send = useAtomSet(sendMessageAtom, { mode: "promiseExit" });
  const askDraft = () => {
    onAbout();
    void send({
      payload: { id: session.id, text: t.extraction.draftRequest, about: point.id },
    });
  };
  const dropPoint = () => void drop({ payload: { id: session.id, point: point.id } });
  return { askDraft, dropPoint };
};

function PointTitle({
  point,
  title,
  onTitle,
}: {
  readonly point: Point;
  readonly title: string;
  readonly onTitle: (title: string) => void;
}) {
  const t = useT();
  const titleInput = (
    <input
      className="write__title"
      aria-label={t.extraction.titleLabel}
      value={title}
      onChange={(event) => onTitle(event.target.value)}
      spellCheck
    />
  );
  return point.origin === "user" || point.origin === "passage" ? (
    titleInput
  ) : (
    <AiText scope="title">{titleInput}</AiText>
  );
}

function PointText({
  textId,
  text,
  aiText,
  onText,
  onRewrote,
  onAbout,
}: {
  readonly textId: string;
  readonly text: string;
  readonly aiText: boolean;
  readonly onText: (text: string) => void;
  readonly onRewrote: () => void;
  readonly onAbout: () => void;
}) {
  const t = useT();
  return (
    <>
      <label className="sr-only" htmlFor={textId}>
        {aiText ? t.extraction.draftLabel : t.extraction.textLabel}
      </label>
      <AiText
        scope="paragraphs"
        count={paragraphCount(text)}
        marked={aiText}
        note={t.extraction.draftMarked}
        action={
          <button
            type="button"
            className="button button--quiet button--small"
            title={t.extraction.rewroteHint}
            onClick={onRewrote}
          >
            {t.extraction.rewrote}
          </button>
        }
      >
        <textarea
          className="textarea write__text"
          id={textId}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onFocus={onAbout}
          spellCheck
        />
      </AiText>
    </>
  );
}

function PointPage({
  pageId,
  video,
  page,
  text,
  onPage,
}: {
  readonly pageId: string;
  readonly video: boolean;
  readonly page: string;
  readonly text: string;
  readonly onPage: (page: string) => void;
}) {
  const t = useT();
  return (
    <div className="write__row">
      <label className="write__page" htmlFor={pageId}>
        {video ? t.watch.time : t.extraction.page}
        <input
          id={pageId}
          className="input"
          placeholder={video ? t.watch.timePlaceholder : undefined}
          value={page}
          onChange={(event) => onPage(event.target.value)}
        />
        <span className="field__optional">({t.common.optional})</span>
      </label>
      <span className="write__words">{t.steps.words(wordCount(text))}</span>
    </div>
  );
}

function LinkActions({
  added,
  onAdd,
  onUndo,
  onDrop,
}: {
  readonly added: boolean;
  readonly onAdd: () => void;
  readonly onUndo: () => void;
  readonly onDrop: () => void;
}) {
  const t = useT();
  if (added) {
    return (
      <>
        <span className="links__added">
          <Check className="point__icon" aria-hidden="true" />
          {t.extraction.linkAdded}
        </span>
        <button type="button" className="button button--quiet button--small" onClick={onUndo}>
          {t.extraction.undo}
        </button>
      </>
    );
  }
  return (
    <>
      <button type="button" className="button button--small" onClick={onAdd}>
        {t.extraction.addLink}
      </button>
      <button type="button" className="button button--quiet button--small" onClick={onDrop}>
        {t.extraction.dropLink}
      </button>
    </>
  );
}

function PointLinks({
  point,
  dropped,
  added,
  onAdded,
  onDrop,
}: {
  readonly point: Point;
  readonly dropped: ReadonlyArray<string>;
  readonly added: ReadonlyArray<string>;
  readonly onAdded: (added: ReadonlyArray<string>) => void;
  readonly onDrop: (note: string) => void;
}) {
  const t = useT();
  const isAdded = (note: string) => added.some((name) => linkKey(name) === linkKey(note));
  const links = point.links.filter(
    (link) => !dropped.some((name) => linkKey(name) === linkKey(link.note)),
  );
  if (links.length === 0) return null;
  return (
    <div className="links">
      <p className="links__head">
        <Link2 className="point__icon" aria-hidden="true" />
        {t.extraction.linksHead}
      </p>
      <ul>
        {links.map((link) => (
          <li key={link.note}>
            <span className="links__note">
              <NoteLink name={link.note} />
              <span className="links__why">{link.why}</span>
            </span>
            <span className="links__act">
              <LinkActions
                added={isAdded(link.note)}
                onAdd={() => onAdded([...added, link.note])}
                onUndo={() => onAdded(added.filter((name) => linkKey(name) !== linkKey(link.note)))}
                onDrop={() => onDrop(link.note)}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SaveNotice({ problem }: { readonly problem: SaveProblem | null }) {
  const t = useT();
  if (problem === null) return null;
  return (
    <Notice tone="error">
      <p>
        {problem.kind === "taken" ? t.extraction.nameTaken(problem.name) : t.extraction.saveFailed}
      </p>
    </Notice>
  );
}

function PointButtons({
  working,
  canSave,
  onAskDraft,
  onDrop,
}: {
  readonly working: boolean;
  readonly canSave: boolean;
  readonly onAskDraft: () => void;
  readonly onDrop: () => void;
}) {
  const t = useT();
  return (
    <div className="button-row">
      <button type="submit" className="button button--primary" disabled={!canSave}>
        {t.extraction.save}
      </button>
      <button type="button" className="button" disabled={working} onClick={onAskDraft}>
        {t.extraction.askDraft}
      </button>
      <button type="button" className="button button--quiet write__drop" onClick={onDrop}>
        {t.extraction.drop}
      </button>
    </div>
  );
}

export function WritePoint({
  session,
  point,
  video,
  shown,
  about,
  onAbout,
}: {
  readonly session: Session;
  readonly point: Point;
  readonly video: boolean;
  readonly shown: boolean;
  readonly about: boolean;
  readonly onAbout: () => void;
}) {
  const textId = useId();
  const pageId = useId();
  const { title, setTitle, text, typeText, aiText, setAiText } = usePointText(point);
  const [page, setPage] = useState(point.page ?? "");
  const [added, setAdded] = useState<ReadonlyArray<string>>([]);
  const [dropped, setDropped] = useState<ReadonlyArray<string>>([]);
  const { problem, canSave, save } = usePointSave(session, point, {
    title,
    text,
    aiText,
    page,
    added,
  });
  const { askDraft, dropPoint } = usePointActions(session, point, onAbout);

  return (
    <form
      className="write"
      id={shown ? elementOf(point.id) : undefined}
      onSubmit={(event) => void save(event)}
    >
      <span className="point__num" data-about={about ? true : undefined}>
        {pointNumber(point)}
      </span>
      <div className="write__body">
        <PointTitle point={point} title={title} onTitle={setTitle} />
        <PointSource point={point} video={video} />
        <PointText
          textId={textId}
          text={text}
          aiText={aiText}
          onText={typeText}
          onRewrote={() => setAiText(false)}
          onAbout={onAbout}
        />
        <PointPage pageId={pageId} video={video} page={page} text={text} onPage={setPage} />
        <PointLinks
          point={point}
          dropped={dropped}
          added={added}
          onAdded={setAdded}
          onDrop={(note) => setDropped([...dropped, note])}
        />
        <SaveNotice problem={problem} />
        <PointButtons
          working={session.working}
          canSave={canSave}
          onAskDraft={askDraft}
          onDrop={dropPoint}
        />
      </div>
    </form>
  );
}

const paragraphCount = (text: string) =>
  text.split(/\n[ \t]*\n/u).filter((paragraph) => paragraph.trim() !== "").length;
