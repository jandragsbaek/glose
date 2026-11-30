import { useAtomSet } from "@effect/atom-react";
import type { Confidence, Session, SessionEntry } from "@glose/contracts";
import * as Exit from "effect/Exit";
import {
  type SubmitEvent,
  type KeyboardEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { useT } from "../i18n/I18n.tsx";
import {
  answerProbeAtom,
  askHintAtom,
  retrySessionAtom,
  sendMessageAtom,
  stopSessionAtom,
} from "../state/sessions.ts";
import { ManageUsageLink } from "./ChatGptConnection.tsx";
import { optionLetter, type PickedOptions, SureChoice } from "./ProbeChoice.tsx";
import { IS_MAC } from "./Session.tsx";
import { Notice } from "./ui.tsx";

type Question = Extract<SessionEntry, { _tag: "ProbeQuestion" }>;

export interface Talk {
  readonly judgment: number | null;
}

export interface AnswerDraft extends PickedOptions {
  readonly talk: Talk | null;
  readonly openTalk: (judgment: number | null) => void;
  readonly closeTalk: () => void;
}

export interface DraftFields {
  readonly talk: RefObject<HTMLTextAreaElement | null>;
  readonly reasoning: RefObject<HTMLTextAreaElement | null>;
}

export function useAnswerDraft(open: number | null): {
  readonly draft: AnswerDraft;
  readonly fields: DraftFields;
} {
  const [picked, setPicked] = useState<{
    readonly question: number;
    readonly choice: ReadonlyArray<number>;
  } | null>(null);
  const [talk, setTalk] = useState<(Talk & { readonly open: number | null }) | null>(null);
  const talkRef = useRef<HTMLTextAreaElement>(null);
  const reasoningRef = useRef<HTMLTextAreaElement>(null);
  return {
    draft: {
      choice: picked !== null && picked.question === open ? picked.choice : [],
      setChoice: (question, choice) => setPicked({ question, choice }),
      talk: talk !== null && talk.open === open ? { judgment: talk.judgment } : null,
      openTalk: (judgment) => {
        flushSync(() => setTalk({ judgment, open }));
        talkRef.current?.focus();
      },
      closeTalk: () => {
        flushSync(() => setTalk(null));
        reasoningRef.current?.focus();
      },
    },
    fields: { talk: talkRef, reasoning: reasoningRef },
  };
}

const dictationOf = () => {
  if (IS_MAC) return "mac";
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Windows")
    ? "windows"
    : "other";
};

const DICTATION = dictationOf();

function SendButton({ disabled }: { readonly disabled: boolean }) {
  const t = useT();
  return (
    <button
      type="submit"
      className="button button--primary"
      disabled={disabled}
      aria-keyshortcuts={IS_MAC ? "Meta+Enter" : "Control+Enter"}
    >
      {t.probe.send}
      <kbd className="key" aria-hidden="true">
        {IS_MAC ? t.session.sendKey.mac : t.session.sendKey.other}
      </kbd>
    </button>
  );
}

export const answerParts = (text: string, asReasoning: boolean) =>
  asReasoning ? { reasoning: text, answer: "" } : { reasoning: "", answer: text };

const sendsOnKey = (send: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    send();
  }
};

const backOf = (open: Question | null, waitsForWhole: boolean) => {
  if (open !== null) return "answer";
  return waitsForWhole ? "close" : null;
};

export function AnswerBox({
  session,
  open,
  draft,
  fields,
  waitsForWhole,
}: {
  readonly session: Session;
  readonly open: Question | null;
  readonly draft: AnswerDraft;
  readonly fields: DraftFields;
  readonly waitsForWhole: boolean;
}) {
  const talking = draft.talk !== null || open === null;
  return (
    <div className="probe__box">
      {open === null ? null : (
        <AnswerForm
          session={session}
          open={open}
          draft={draft}
          reasoningRef={fields.reasoning}
          hidden={talking}
        />
      )}
      <TalkForm
        session={session}
        open={open}
        judgment={draft.talk?.judgment ?? null}
        back={backOf(open, waitsForWhole)}
        onBack={draft.closeTalk}
        onSent={draft.closeTalk}
        textRef={fields.talk}
        hidden={!talking}
      />
    </div>
  );
}

function AnswerForm({
  session,
  open,
  draft,
  reasoningRef,
  hidden,
}: {
  readonly session: Session;
  readonly open: Question;
  readonly draft: AnswerDraft;
  readonly reasoningRef: RefObject<HTMLTextAreaElement | null>;
  readonly hidden: boolean;
}) {
  const t = useT();
  const textId = useId();
  const textHintId = useId();
  const chosenId = useId();
  const answering = useAnswerSend({ session, open, draft });
  const { text, setText, sure, setSure, ready, submit } = answering;
  const choice = open.choice;

  const onKeyDown = sendsOnKey(() => void submit(false));

  return (
    <form className="probe__box-in" hidden={hidden} onSubmit={(event) => void submit(false, event)}>
      <div className="probe__field">
        <div className="probe__label-row">
          <label className="probe__label" htmlFor={textId}>
            {choice === undefined ? t.probe.answer : t.probe.reasoning}
            <span className="probe__for"> · {t.probe.question(open.number)}</span>
          </label>
          <button
            type="button"
            className="link-button probe__switch"
            onClick={() => draft.openTalk(null)}
          >
            {t.probe.talk}
          </button>
        </div>
        <p className="field__hint" id={textHintId}>
          {t.probe.dictate[DICTATION]}
        </p>
        <textarea
          ref={reasoningRef}
          className="composer__text probe__reasoning"
          id={textId}
          aria-describedby={textHintId}
          placeholder={
            choice === undefined ? t.probe.openPlaceholder : t.probe.choiceReasoningPlaceholder
          }
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          spellCheck
        />
        <SureChoice value={sure} onChange={setSure} disabled={!ready} />
      </div>
      <AnswerFoot
        session={session}
        chosen={{ id: chosenId, shown: choice !== undefined, choice: draft.choice }}
        answering={answering}
      />
    </form>
  );
}

function useAnswerSend({
  session,
  open,
  draft,
}: {
  readonly session: Session;
  readonly open: Question;
  readonly draft: AnswerDraft;
}) {
  const [text, setText] = useState("");
  const [sure, setSure] = useState<Confidence | null>(null);
  const [failed, setFailed] = useState<"answer" | "hint" | null>(null);
  const send = useAtomSet(answerProbeAtom, { mode: "promiseExit" });
  const hint = useAtomSet(askHintAtom, { mode: "promiseExit" });
  const stop = useAtomSet(stopSessionAtom);
  const choice = open.choice;
  const ready = !session.working;
  const canSend = ready && (choice === undefined ? text.trim() !== "" : draft.choice.length > 0);

  const submit = async (teachMe: boolean, event?: SubmitEvent) => {
    event?.preventDefault();
    if (!ready || (!teachMe && !canSend)) return;
    const exit = await send({
      payload: {
        id: session.id,
        question: open.number,
        ...answerParts(text, teachMe || choice !== undefined),
        teachMe,
        ...(teachMe || choice === undefined ? {} : { choice: draft.choice }),
        ...(teachMe || sure === null ? {} : { confidence: sure }),
      },
    });
    setFailed(Exit.isFailure(exit) ? "answer" : null);
    if (Exit.isSuccess(exit)) {
      setText("");
      setSure(null);
    }
  };

  const askHint = async () => {
    const exit = await hint({ payload: { id: session.id, question: open.number } });
    setFailed(Exit.isFailure(exit) ? "hint" : null);
  };

  const stopNow = () => stop({ payload: { id: session.id } });

  return { text, setText, sure, setSure, failed, ready, canSend, submit, askHint, stopNow };
}

function AnswerFoot({
  session,
  chosen,
  answering,
}: {
  readonly session: Session;
  readonly chosen: {
    readonly id: string;
    readonly shown: boolean;
    readonly choice: ReadonlyArray<number>;
  };
  readonly answering: ReturnType<typeof useAnswerSend>;
}) {
  const t = useT();
  const { failed, canSend, submit, askHint, stopNow } = answering;
  return (
    <div className="probe__field">
      {chosen.shown ? (
        <>
          <p className="probe__label" id={chosen.id}>
            {t.probe.yourChoice}
          </p>
          <p className="probe__chosen" aria-labelledby={chosen.id}>
            {chosen.choice.length === 0 ? (
              <span className="probe__for">{t.probe.noChoice}</span>
            ) : (
              chosen.choice.map((index) => optionLetter(index)).join(", ")
            )}
          </p>
        </>
      ) : null}
      {failed === null ? null : (
        <Notice tone="error">
          <p>{failed === "hint" ? t.probe.hintFailed : t.probe.sendFailed}</p>
        </Notice>
      )}
      <div className="probe__actions">
        <SendButton disabled={!canSend} />
        {session.working ? (
          <button type="button" className="button" onClick={stopNow}>
            {t.session.stop}
          </button>
        ) : null}
      </div>
      {session.working ? null : (
        <div className="probe__help">
          <button type="button" className="button button--quiet" onClick={() => void askHint()}>
            {t.probe.hint}
          </button>
          <button type="button" className="button button--quiet" onClick={() => void submit(true)}>
            {t.probe.teachMe}
          </button>
        </div>
      )}
      <p className="probe__plan">
        {t.chatgpt.usingPlan}. <ManageUsageLink />
      </p>
    </div>
  );
}

type Messages = ReturnType<typeof useT>;

const aboutOf = (t: Messages, judgment: number | null, open: Question | null) => {
  if (judgment !== null) return t.probe.talkAboutJudgment(judgment);
  return open === null ? null : t.probe.talkAbout(open.number);
};

function useTalkSend({
  session,
  subject: { open, judgment },
  onSent,
}: {
  readonly session: Session;
  readonly subject: { readonly open: Question | null; readonly judgment: number | null };
  readonly onSent: () => void;
}) {
  const subject = judgment === null ? `q${open?.number ?? 0}` : `j${judgment}`;
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const text = drafts[subject] ?? "";
  const setText = (value: string) => setDrafts((all) => ({ ...all, [subject]: value }));
  const [failed, setFailed] = useState(false);
  const send = useAtomSet(sendMessageAtom, { mode: "promiseExit" });
  const stop = useAtomSet(stopSessionAtom);
  const retry = useAtomSet(retrySessionAtom);
  const canSend = !session.working && text.trim() !== "";

  const submit = async (event?: SubmitEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    const exit = await send({
      payload: {
        id: session.id,
        text,
        ...(judgment === null ? {} : { judgment }),
      },
    });
    setFailed(Exit.isFailure(exit));
    if (Exit.isSuccess(exit)) {
      setText("");
      onSent();
    }
  };

  const stopNow = () => stop({ payload: { id: session.id } });
  const askNext = () => retry({ payload: { id: session.id } });

  return { text, setText, failed, canSend, submit, stopNow, askNext };
}

interface More {
  readonly working: boolean;
  readonly asksNext: boolean;
  readonly stopNow: () => void;
  readonly askNext: () => void;
}

function TalkMore({ more }: { readonly more: More }) {
  const t = useT();
  if (more.working) {
    return (
      <button type="button" className="button" onClick={more.stopNow}>
        {t.session.stop}
      </button>
    );
  }
  return more.asksNext ? (
    <button type="button" className="button" onClick={more.askNext}>
      {t.probe.askNext}
    </button>
  ) : null;
}

function TalkForm({
  session,
  open,
  judgment,
  back,
  onBack,
  onSent,
  textRef,
  hidden,
}: {
  readonly session: Session;
  readonly open: Question | null;
  readonly judgment: number | null;
  readonly back: "answer" | "close" | null;
  readonly onBack: () => void;
  readonly onSent: () => void;
  readonly textRef: RefObject<HTMLTextAreaElement | null>;
  readonly hidden: boolean;
}) {
  const t = useT();
  const textId = useId();
  const hintId = useId();
  const talk = useTalkSend({ session, subject: { open, judgment }, onSent });
  const about = aboutOf(t, judgment, open);

  return (
    <form className="probe__box-in" hidden={hidden} onSubmit={(event) => void talk.submit(event)}>
      <div className="probe__field">
        <div className="probe__label-row">
          <label className="probe__label" htmlFor={textId}>
            {t.probe.talkLabel}
            {about === null ? null : <span className="probe__for"> · {about}</span>}
          </label>
          {back === null ? null : (
            <button type="button" className="link-button probe__switch" onClick={onBack}>
              {back === "answer" ? t.probe.backToAnswer : t.probe.closeTalk}
            </button>
          )}
        </div>
        <p className="field__hint" id={hintId}>
          {open === null ? t.probe.talkHintNoQuestion : t.probe.talkHint}
        </p>
        <textarea
          ref={textRef}
          className="composer__text probe__reasoning"
          id={textId}
          aria-describedby={hintId}
          placeholder={t.probe.talkPlaceholder}
          value={talk.text}
          onChange={(event) => talk.setText(event.target.value)}
          onKeyDown={sendsOnKey(() => void talk.submit())}
          spellCheck
        />
      </div>
      <TalkFoot
        failed={talk.failed}
        canSend={talk.canSend}
        more={{
          working: session.working,
          asksNext: open === null && back === null,
          stopNow: talk.stopNow,
          askNext: talk.askNext,
        }}
      />
    </form>
  );
}

function TalkFoot({
  failed,
  canSend,
  more,
}: {
  readonly failed: boolean;
  readonly canSend: boolean;
  readonly more: More;
}) {
  const t = useT();
  return (
    <div className="probe__field probe__field--talk">
      {failed ? (
        <Notice tone="error">
          <p>{t.probe.messageFailed}</p>
        </Notice>
      ) : null}
      <p className="probe__plan">
        {t.chatgpt.usingPlan}. <ManageUsageLink />
      </p>
      <div className="probe__actions">
        <SendButton disabled={!canSend} />
        <TalkMore more={more} />
      </div>
    </div>
  );
}
