import { useAtomSet } from "@effect/atom-react";
import { type ResearchAsk, type Session } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { useId, useState } from "react";

import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { startResearchAtom } from "../state/research.ts";
import { Composer, NeedsChatGpt, SessionProblem, Transcript, useChatGptReady } from "./Session.tsx";
import { Notice, Panel } from "./ui.tsx";

const ASKS: ReadonlyArray<ResearchAsk> = ["learn", "back", "check", "bridge"];

export function Research({
  draft,
  session,
  title,
  text,
  notes,
  extending = false,
  onStarted,
}: {
  readonly draft: string;
  readonly session: Session | null;
  readonly title: string;
  readonly text: string;
  readonly notes: ReadonlyArray<string>;
  readonly extending?: boolean;
  readonly onStarted: (draft: string, session: string) => void;
}) {
  const t = useT();
  const ready = useChatGptReady();
  const last = session?.entries.findLast((entry) => entry._tag === "ResearchStart");
  const lastAsk = last?._tag === "ResearchStart" ? last.ask : "learn";
  const lastWords = last?._tag === "ResearchStart" ? last.title : title;
  return (
    <Panel title={t.research.title} initial="rubric" meta={t.research.meta}>
      <div className="panel__body stack research">
        {session === null ? (
          <>
            <p className="field__hint">{t.research.intro}</p>
            {ready ? (
              <AskForm
                draft={draft}
                title={title}
                text={text}
                notes={notes}
                extending={extending}
                onStarted={onStarted}
              />
            ) : (
              <NeedsChatGpt title={t.research.needsChatGpt} body={t.research.needsChatGptBody} />
            )}
          </>
        ) : (
          <>
            <Transcript session={session} />
            <SessionProblem session={session} />
            <details className="aside research__again">
              <summary>{t.research.again}</summary>
              <div className="aside__body">
                <AskForm
                  draft={draft}
                  title={title}
                  text={text}
                  notes={notes}
                  extending={extending}
                  again
                  initialAsk={lastAsk}
                  initialWords={lastWords}
                  busy={session.working}
                  onStarted={onStarted}
                />
              </div>
            </details>
            <Composer session={session} placeholder={t.research.placeholder} />
          </>
        )}
      </div>
    </Panel>
  );
}

type AskProblem = "needsTitle" | "needsWords" | "bridgeMissing" | "failed";

interface AskFormProps {
  readonly draft: string;
  readonly title: string;
  readonly text: string;
  readonly notes: ReadonlyArray<string>;
  readonly extending?: boolean;
  readonly again?: boolean;
  readonly initialAsk?: ResearchAsk;
  readonly initialWords?: string;
  readonly busy?: boolean;
  readonly onStarted: (draft: string, session: string) => void;
}

interface AskStart {
  readonly draft: string;
  readonly title: string;
  readonly text: string;
  readonly notes: ReadonlyArray<string>;
  readonly extending: boolean;
  readonly initialAsk: ResearchAsk;
  readonly initialWords: string;
  readonly onStarted: (draft: string, session: string) => void;
}

interface AskIds {
  readonly name: string;
  readonly question: string;
  readonly questionHint: string;
  readonly from: string;
  readonly to: string;
  readonly list: string;
  readonly problem: string;
  readonly words: string;
  readonly wordsHint: string;
}

function AskForm({
  draft,
  title,
  text,
  notes,
  extending = false,
  again = false,
  initialAsk = "learn",
  initialWords = title,
  busy = false,
  onStarted,
}: AskFormProps) {
  const t = useT();
  const form = useAskForm({
    draft,
    title,
    text,
    notes,
    extending,
    initialAsk,
    initialWords,
    onStarted,
  });

  return (
    <form
      className="stack research__ask"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit();
      }}
    >
      {extending ? (
        <WordsField ids={form.ids} words={form.words} onWords={form.changeWords} />
      ) : null}
      <AskChoices name={form.ids.name} asks={form.asks} ask={form.ask} onAsk={form.choose} />
      {form.ask === "bridge" ? (
        <BridgeFields
          ids={form.ids}
          notes={notes}
          from={form.from}
          to={form.to}
          onFrom={form.setFrom}
          onTo={form.setTo}
        />
      ) : null}
      <QuestionField ids={form.ids} question={form.question} onQuestion={form.setQuestion} />
      {form.problem === null ? null : <AskNotice problem={form.problem} id={form.ids.problem} />}
      <p className="button-row">
        <button
          type="submit"
          className={again ? "button" : "button button--primary"}
          disabled={form.starting || busy}
        >
          {again ? t.research.again : t.research.start}
        </button>
      </p>
    </form>
  );
}

function useAskIds(): AskIds {
  const name = useId();
  const question = useId();
  const questionHint = useId();
  const from = useId();
  const to = useId();
  const list = useId();
  const problem = useId();
  const words = useId();
  const wordsHint = useId();
  return { name, question, questionHint, from, to, list, problem, words, wordsHint };
}

function useAskForm({
  draft,
  title,
  text,
  notes,
  extending,
  initialAsk,
  initialWords,
  onStarted,
}: AskStart) {
  const start = useAtomSet(startResearchAtom, { mode: "promiseExit" });
  const ids = useAskIds();
  const fields = useAskFields(
    extending && initialAsk === "bridge" ? "learn" : initialAsk,
    initialWords,
  );
  const { ask, words, question, from, to, setProblem, setStarting } = fields;
  const asks = extending ? ASKS.filter((option) => option !== "bridge") : ASKS;

  const known = new Map(notes.map((note) => [note.toLocaleLowerCase("und"), note]));
  const pick = (value: string) => known.get(value.trim().toLocaleLowerCase("und")) ?? null;

  const submit = async () => {
    const bridge = ask === "bridge" ? [pick(from), pick(to)] : [];
    const found = startProblem({ ask, bridge, extending, words, question, title, text });
    if (found !== null) {
      setProblem(found);
      return;
    }
    setProblem(null);
    setStarting(true);
    const exit = await start({
      payload: {
        draft,
        ask,
        title: extending ? words : title,
        text: extending ? "" : text,
        question,
        notes: extending ? [] : bridge.filter((note) => note !== null),
      },
    });
    setStarting(false);
    if (Exit.isSuccess(exit)) {
      fields.setQuestion("");
      onStarted(draft, exit.value.id);
    } else setProblem("failed");
  };

  return { ...fields, ids, asks, submit };
}

function useAskFields(initialAsk: ResearchAsk, initialWords: string) {
  const [ask, setAsk] = useState<ResearchAsk>(initialAsk);
  const [words, setWords] = useState(initialWords);
  const [question, setQuestion] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<AskProblem | null>(null);

  const changeWords = (value: string) => {
    setWords(value);
    if (problem === "needsWords") setProblem(null);
  };
  const choose = (option: ResearchAsk) => {
    setAsk(option);
    setProblem(null);
  };

  return {
    ask,
    words,
    question,
    from,
    to,
    starting,
    problem,
    changeWords,
    choose,
    setQuestion,
    setFrom,
    setTo,
    setStarting,
    setProblem,
  };
}

function startProblem({
  ask,
  bridge,
  extending,
  words,
  question,
  title,
  text,
}: {
  readonly ask: ResearchAsk;
  readonly bridge: ReadonlyArray<string | null>;
  readonly extending: boolean;
  readonly words: string;
  readonly question: string;
  readonly title: string;
  readonly text: string;
}): AskProblem | null {
  if (ask === "bridge" && (bridge.some((note) => note === null) || bridge[0] === bridge[1])) {
    return "bridgeMissing";
  }
  if (extending && words.trim() === "" && question.trim() === "") return "needsWords";
  if (
    !extending &&
    ask !== "bridge" &&
    title.trim() === "" &&
    text.trim() === "" &&
    question.trim() === ""
  ) {
    return "needsTitle";
  }
  return null;
}

function WordsField({
  ids,
  words,
  onWords,
}: {
  readonly ids: AskIds;
  readonly words: string;
  readonly onWords: (value: string) => void;
}) {
  const t = useT();
  return (
    <div className="field research__words">
      <label className="field__label" htmlFor={ids.words}>
        {t.notePage.wordsLabel}
      </label>
      <textarea
        id={ids.words}
        className="textarea research__question"
        rows={2}
        value={words}
        aria-describedby={ids.wordsHint}
        onChange={(event) => onWords(event.target.value)}
        spellCheck
      />
      <p className="field__hint" id={ids.wordsHint}>
        {t.notePage.wordsHint}
      </p>
    </div>
  );
}

function AskChoices({
  name,
  asks,
  ask,
  onAsk,
}: {
  readonly name: string;
  readonly asks: ReadonlyArray<ResearchAsk>;
  readonly ask: ResearchAsk;
  readonly onAsk: (option: ResearchAsk) => void;
}) {
  const t = useT();
  return (
    <fieldset className="fieldset research__asks">
      <legend className="field__label">{t.research.askLegend}</legend>
      {asks.map((option) => (
        <label key={option} className="choice start-choice research__choice">
          <input
            type="radio"
            name={name}
            value={option}
            checked={ask === option}
            onChange={() => onAsk(option)}
          />
          <span className="start-choice__text">
            <span>{t.research.asks[option]}</span>
            <span className="field__hint">{t.research.askHints[option]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function BridgeFields({
  ids,
  notes,
  from,
  to,
  onFrom,
  onTo,
}: {
  readonly ids: AskIds;
  readonly notes: ReadonlyArray<string>;
  readonly from: string;
  readonly to: string;
  readonly onFrom: (value: string) => void;
  readonly onTo: (value: string) => void;
}) {
  const t = useT();
  return (
    <div className="research__bridge">
      <datalist id={ids.list}>
        {notes.map((note) => (
          <option key={note} value={note} />
        ))}
      </datalist>
      <label className="field" htmlFor={ids.from}>
        <span className="field__label">{t.research.bridgeFrom}</span>
        <input
          id={ids.from}
          className="input"
          list={ids.list}
          value={from}
          placeholder={t.research.bridgePlaceholder}
          onChange={(event) => onFrom(event.target.value)}
        />
      </label>
      <label className="field" htmlFor={ids.to}>
        <span className="field__label">{t.research.bridgeTo}</span>
        <input
          id={ids.to}
          className="input"
          list={ids.list}
          value={to}
          placeholder={t.research.bridgePlaceholder}
          onChange={(event) => onTo(event.target.value)}
        />
      </label>
    </div>
  );
}

function QuestionField({
  ids,
  question,
  onQuestion,
}: {
  readonly ids: AskIds;
  readonly question: string;
  readonly onQuestion: (value: string) => void;
}) {
  const t = useT();
  return (
    <div className="field">
      <label className="field__label" htmlFor={ids.question}>
        {t.research.questionLabel}
      </label>
      <textarea
        id={ids.question}
        className="textarea research__question"
        rows={2}
        value={question}
        aria-describedby={ids.questionHint}
        onChange={(event) => onQuestion(event.target.value)}
        spellCheck
      />
      <p className="field__hint" id={ids.questionHint}>
        {t.research.questionHint}
      </p>
    </div>
  );
}

function AskNotice({ problem, id }: { readonly problem: AskProblem; readonly id: string }) {
  const t = useT();
  return (
    <Notice tone={problem === "failed" ? "error" : "warning"}>
      <p id={id}>{problemText(t, problem)}</p>
    </Notice>
  );
}

function problemText(t: Messages, problem: AskProblem): string {
  if (problem === "failed") return t.research.startFailed;
  if (problem === "needsWords") return t.notePage.needsWords;
  return t.research[problem];
}
