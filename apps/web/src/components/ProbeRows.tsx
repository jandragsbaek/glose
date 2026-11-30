import { judgmentsOf, type Session, type SessionEntry } from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { absurd } from "effect/Function";

import { useT } from "../i18n/I18n.tsx";
import type { AnswerDraft } from "./ProbeAnswer.tsx";
import { ChoiceOptions } from "./ProbeChoice.tsx";
import { AnswerView, Judgment } from "./ProbeJudgment.tsx";
import { AiStep, MessageText, ToolUses } from "./Session.tsx";

type Entry<T extends SessionEntry["_tag"]> = Extract<SessionEntry, { _tag: T }>;

export type Row =
  | { readonly kind: "tools"; readonly uses: ReadonlyArray<Entry<"ToolUse">> }
  | { readonly kind: "entry"; readonly entry: SessionEntry }
  | {
      readonly kind: "answer";
      readonly answer: Entry<"ProbeAnswer">;
      readonly judgment: Entry<"ProbeJudgment"> | undefined;
    }
  | { readonly kind: "judged-again"; readonly judgment: Entry<"ProbeJudgment"> };

export interface RowContext {
  readonly session: Session;
  readonly draft: AnswerDraft;
  readonly open: Entry<"ProbeQuestion"> | null;
  readonly onDispute: ((question: number) => void) | null;
}

const questionOf = (entries: ReadonlyArray<SessionEntry>, number: number) =>
  entries.find(
    (entry): entry is Entry<"ProbeQuestion"> =>
      entry._tag === "ProbeQuestion" && entry.number === number,
  );

const answerOf = (entries: ReadonlyArray<SessionEntry>, question: number) =>
  entries.find(
    (entry): entry is Entry<"ProbeAnswer"> =>
      entry._tag === "ProbeAnswer" && entry.question === question,
  );

export const rowsOf = (entries: ReadonlyArray<SessionEntry>): ReadonlyArray<Row> => {
  const rows: Array<Row> = [];
  for (const entry of entries) {
    const last = rows.at(-1);
    if (entry._tag === "ToolUse") {
      if (last?.kind === "tools") {
        rows[rows.length - 1] = { kind: "tools", uses: [...last.uses, entry] };
      } else rows.push({ kind: "tools", uses: [entry] });
    } else if (entry._tag === "ProbeAnswer") {
      rows.push({
        kind: "answer",
        answer: entry,
        judgment: judgmentsOf(entries, entry.question)[0],
      });
    } else if (entry._tag === "ProbeJudgment") {
      if (judgmentsOf(entries, entry.question)[0] !== entry) {
        rows.push({ kind: "judged-again", judgment: entry });
      }
    } else if (entry._tag !== "ProbeFinished") {
      rows.push({ kind: "entry", entry });
    }
  }
  return rows;
};

type Follow = ((node: HTMLElement | null) => void) | undefined;

export function ProbeRow({
  row,
  context,
  follow,
}: {
  readonly row: Row;
  readonly context: RowContext;
  readonly follow: Follow;
}) {
  const t = useT();
  const { session, onDispute } = context;
  const dispute = (question: number) =>
    onDispute === null || session.working ? undefined : () => onDispute(question);
  if (row.kind === "tools") {
    return (
      <li className="probe__row" ref={follow}>
        <div className="probe__main">
          <ToolUses uses={row.uses} />
        </div>
      </li>
    );
  }
  if (row.kind === "answer") {
    return (
      <li className="probe__row" ref={follow}>
        <div className="probe__main">
          <AnswerView
            answer={row.answer}
            question={questionOf(session.entries, row.answer.question)}
            quote={row.judgment?.quote ?? null}
          />
        </div>
        {row.judgment === undefined ? null : (
          <Judgment
            judgment={row.judgment}
            answer={row.answer}
            onDispute={dispute(row.answer.question)}
          />
        )}
      </li>
    );
  }
  if (row.kind === "judged-again") {
    return (
      <li className="probe__row" ref={follow}>
        <div className="probe__main">
          <p className="probe__again">{t.probe.judgedAgainOf(row.judgment.question)}</p>
        </div>
        <Judgment
          judgment={row.judgment}
          answer={answerOf(session.entries, row.judgment.question)}
          again
          onDispute={dispute(row.judgment.question)}
        />
      </li>
    );
  }
  return <EntryRow entry={row.entry} context={context} follow={follow} />;
}

interface Shown<T extends SessionEntry["_tag"]> {
  readonly entry: Entry<T>;
  readonly context: RowContext;
  readonly follow: Follow;
}

function QuestionRow({ entry, context, follow }: Shown<"ProbeQuestion">) {
  const t = useT();
  const { session, draft, open } = context;
  return (
    <li className="probe__row" ref={follow}>
      <div className="probe__main probe__question">
        <p className="probe__who">
          {t.session.ai} <span className="probe__qn">{t.probe.question(entry.number)}</span>
          <span className="probe__topic">
            {entry.topic}
            {entry.again === null ? null : ` · ${t.probe.again(entry.again)}`}
            {entry.paragraph === undefined
              ? null
              : ` · ${t.reader.probe.onParagraph(entry.paragraph)}`}
          </span>
        </p>
        <p className="probe__ask">
          <span className="sr-only">{t.probe.questionLabel(entry.number)}: </span>
          {entry.text}
        </p>
        <ChoiceOptions
          question={entry}
          answer={answerOf(session.entries, entry.number)}
          draft={open?.number === entry.number ? draft : null}
          disabled={session.working || draft.talk !== null}
        />
      </div>
    </li>
  );
}

function HintRow({ entry, follow }: Shown<"ProbeHint">) {
  const t = useT();
  return (
    <li className="probe__row" ref={follow}>
      <div
        className="probe__main ai-text probe__hint"
        data-scope="paragraphs"
        role="group"
        aria-label={t.probe.hintGloss(entry.question)}
      >
        <p className="ai-text__gloss">{t.probe.hintGloss(entry.question)}</p>
        <MessageText text={entry.text} points={[]} onPoint={undefined} />
      </div>
    </li>
  );
}

function LineRow({
  className,
  text,
  follow,
}: {
  readonly className: string;
  readonly text: string;
  readonly follow: Follow;
}) {
  return (
    <li className="probe__row" ref={follow}>
      <div className="probe__main">
        <p className={className}>{text}</p>
      </div>
    </li>
  );
}

function PlanRow({ entry, follow }: Shown<"ProbePlan">) {
  const t = useT();
  return (
    <li className="probe__row" ref={follow}>
      <div className="probe__main">
        <p className="probe__planned">
          <span className="probe__part">{t.probe.planned}</span>
          <span>{entry.topics.join(" · ")}</span>
        </p>
      </div>
    </li>
  );
}

function TaughtRow({ entry, context, follow }: Shown<"ProbeTaught">) {
  const t = useT();
  return (
    <li className="probe__row" ref={follow}>
      <div
        className="probe__main ai-text probe__taught"
        data-scope="part"
        role="group"
        aria-label={entry.kind === "gap" ? t.probe.taught(entry.question) : t.probe.intro}
      >
        <p className="ai-text__gloss">
          {entry.kind === "gap" ? t.probe.taught(entry.question) : t.probe.intro}
          <span className="probe__taught-topic"> · {entry.topic}</span>
        </p>
        <MessageText text={entry.text} points={[]} onPoint={undefined} />
        <p className="probe__check">
          <BookOpen className="probe__icon" aria-hidden="true" />
          {entry.paragraph === undefined ? (
            t.probe.checkCopy
          ) : (
            <Link
              to="/sources/$sourceId"
              params={{ sourceId: context.session.subject }}
              search={{ text: 1, p: entry.paragraph }}
            >
              {t.reader.margin.fromText(entry.paragraph)}
            </Link>
          )}
        </p>
      </div>
    </li>
  );
}

function FocusRow({ entry, context, follow }: Shown<"ProbeFocus">) {
  const t = useT();
  return (
    <li className="probe__row" ref={follow}>
      <div className="probe__main you probe__focus">
        <p className="you__who">{t.reader.probe.focus(entry.paragraph)}</p>
        <blockquote className="probe__focus-quote">
          <Link
            to="/sources/$sourceId"
            params={{ sourceId: context.session.subject }}
            search={{ text: 1, p: entry.paragraph }}
          >
            {entry.text}
          </Link>
        </blockquote>
      </div>
    </li>
  );
}

function UserRow({ entry, follow }: Shown<"UserMessage">) {
  const t = useT();
  return (
    <li className="probe__row" ref={follow}>
      <div className="probe__main you">
        <p className="you__who">
          {t.probe.you(entry.question === undefined ? null : t.probe.question(entry.question))}
        </p>
        <p className="you__text">{entry.text}</p>
      </div>
    </li>
  );
}

type RowEntry = Entry<
  "ProbeQuestion" | "ProbeHint" | "ProbePlan" | "ProbeTaught" | "ProbeFocus" | "UserMessage"
>;
type PlainEntry = Exclude<SessionEntry, RowEntry>;

const ROW_TAGS: Readonly<Record<RowEntry["_tag"], true>> = {
  ProbeQuestion: true,
  ProbeHint: true,
  ProbePlan: true,
  ProbeTaught: true,
  ProbeFocus: true,
  UserMessage: true,
};

const isPlain = (entry: SessionEntry): entry is PlainEntry => !Object.hasOwn(ROW_TAGS, entry._tag);

function EntryRow({
  entry,
  context,
  follow,
}: {
  readonly entry: SessionEntry;
  readonly context: RowContext;
  readonly follow: Follow;
}) {
  if (isPlain(entry)) return <PlainRow entry={entry} context={context} follow={follow} />;
  switch (entry._tag) {
    case "ProbeQuestion":
      return <QuestionRow entry={entry} context={context} follow={follow} />;
    case "ProbeHint":
      return <HintRow entry={entry} context={context} follow={follow} />;
    case "ProbePlan":
      return <PlanRow entry={entry} context={context} follow={follow} />;
    case "ProbeTaught":
      return <TaughtRow entry={entry} context={context} follow={follow} />;
    case "ProbeFocus":
      return <FocusRow entry={entry} context={context} follow={follow} />;
    case "UserMessage":
      return <UserRow entry={entry} context={context} follow={follow} />;
    default:
      return absurd<null>(entry);
  }
}

function PlainRow({
  entry,
  context,
  follow,
}: {
  readonly entry: PlainEntry;
  readonly context: RowContext;
  readonly follow: Follow;
}) {
  const t = useT();
  switch (entry._tag) {
    case "ProbeHintAsked":
      return <LineRow className="probe__teach-me" text={t.probe.hintAsked} follow={follow} />;
    case "ProbeFocusDone":
      return entry.paragraph === 0 ? null : (
        <LineRow
          className="probe__covered"
          text={t.reader.probe.focusDone(entry.paragraph)}
          follow={follow}
        />
      );
    case "ProbeCovered":
      return <LineRow className="probe__covered" text={t.probe.covered} follow={follow} />;
    case "AiMessage":
    case "Thinking":
      return (
        <li className="probe__row" ref={follow}>
          <div className="probe__main probe__say">
            <AiStep entry={entry} session={context.session} points={[]} onPoint={undefined} />
          </div>
        </li>
      );
    case "CardProposals":
    case "FoundPages":
    case "Passage":
    case "Points":
    case "ProbeAnswer":
    case "ProbeFinished":
    case "ProbeJudgment":
    case "ReadingListStart":
    case "ResearchLinks":
    case "ResearchStart":
    case "ToolUse":
    case "WebSearchOff":
    default:
      return null;
  }
}
