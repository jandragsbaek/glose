import {
  answerState,
  type ReasoningVerdict,
  type ResultVerdict,
  type SessionEntry,
} from "@glose/contracts";
import { Check, Minus, TriangleAlert } from "lucide-react";
import { type ReactNode, useId } from "react";

import { useT } from "../i18n/I18n.tsx";
import { optionLetter } from "./ProbeChoice.tsx";

type Entry<T extends SessionEntry["_tag"]> = Extract<SessionEntry, { _tag: T }>;

function withQuote(text: string, quote: string | null): ReactNode {
  if (quote === null) return text;
  const at = text.indexOf(quote);
  if (at === -1) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="probe__quote">{quote}</mark>
      {text.slice(at + quote.length)}
    </>
  );
}

export function AnswerView({
  answer,
  question,
  quote,
}: {
  readonly answer: Entry<"ProbeAnswer">;
  readonly question: Entry<"ProbeQuestion"> | undefined;
  readonly quote: string | null;
}) {
  const t = useT();
  const options = question?.choice?.options ?? [];
  return (
    <div className="you probe__answer">
      {answer.teachMe ? <p className="probe__teach-me">{t.probe.teachMeAsked}</p> : null}
      {answer.reasoning === "" ? null : (
        <div>
          <p className="probe__part">{t.probe.reasoning}</p>
          <p className="you__text">{withQuote(answer.reasoning, quote)}</p>
        </div>
      )}
      {answer.answer === "" ? null : (
        <div className="probe__result">
          <p className="probe__part">{t.probe.answer}</p>
          <p className="you__text probe__result-text">
            {quote !== null && answer.reasoning.includes(quote)
              ? answer.answer
              : withQuote(answer.answer, quote)}
          </p>
        </div>
      )}
      {answer.choice === undefined ? null : (
        <div className="probe__result">
          <p className="probe__part">{t.probe.yourChoice}</p>
          <p className="you__text probe__result-text">
            {answer.choice
              .map((index) => `${optionLetter(index)} · ${options[index] ?? ""}`)
              .join("; ")}
          </p>
        </div>
      )}
      {answer.confidence === undefined ? null : (
        <p className="probe__sure-shown">
          <span className="probe__part">{t.probe.sureShort}</span>{" "}
          {t.probe.confidence[answer.confidence]}
        </p>
      )}
    </div>
  );
}

const reasoningTone = (verdict: ReasoningVerdict): "good" | "none" | "gap" => {
  if (verdict === "sound") return "good";
  return verdict === "none" ? "none" : "gap";
};
const resultTone = (verdict: ResultVerdict) => (verdict === "right" ? "good" : "gap");

const VERDICT_ICONS = { good: Check, gap: TriangleAlert, none: Minus } as const;

export function VerdictIcon({ tone }: { readonly tone: "good" | "gap" | "none" }) {
  const Icon = VERDICT_ICONS[tone];
  return <Icon className="verdict__icon" aria-hidden="true" />;
}

export function Judgment({
  judgment,
  answer,
  again = false,
  onDispute,
}: {
  readonly judgment: Entry<"ProbeJudgment">;
  readonly answer: Entry<"ProbeAnswer"> | undefined;
  readonly again?: boolean;
  readonly onDispute?: (() => void) | undefined;
}) {
  const t = useT();
  const headingId = useId();
  return (
    <aside className="probe__gloss" aria-labelledby={headingId}>
      <p className="probe__gloss-head" id={headingId}>
        {again ? t.probe.judgedAgain : t.probe.judged}
      </p>
      <div className="verdict" data-tone={reasoningTone(judgment.reasoning)}>
        <VerdictIcon tone={reasoningTone(judgment.reasoning)} />
        <div>
          <p className="verdict__name">{t.probe.reasoningVerdicts[judgment.reasoning]}</p>
          {judgment.reasoningWhy === "" ? null : (
            <p className="verdict__why">{judgment.reasoningWhy}</p>
          )}
        </div>
      </div>
      <div className="verdict" data-tone={resultTone(judgment.result)}>
        <VerdictIcon tone={resultTone(judgment.result)} />
        <div>
          <p className="verdict__name">{t.probe.resultVerdicts[judgment.result]}</p>
          {judgment.resultWhy === "" ? null : <p className="verdict__why">{judgment.resultWhy}</p>}
        </div>
      </div>
      {answerState(judgment, answer) === "unconfirmed" ? (
        <div className="verdict" data-tone="none">
          <VerdictIcon tone="none" />
          <div>
            <p className="verdict__name">{t.probe.states.unconfirmed}</p>
            <p className="verdict__why">
              {t.probe.unconfirmedWhy[answer?.confidence === "guess" ? "guess" : "bare"]}
            </p>
          </div>
        </div>
      ) : null}
      {onDispute === undefined ? null : (
        <button type="button" className="link-button probe__dispute" onClick={onDispute}>
          {t.probe.dispute}
        </button>
      )}
    </aside>
  );
}
