import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import type { Rating, ReviewCard, ReviewQueue } from "@glose/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Exit from "effect/Exit";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { useT } from "../i18n/I18n.tsx";
import { RECALL_KEYS, recordReviewAtom, reviewQueueAtom } from "../state/recall.ts";
import { AiText } from "./NoteText.tsx";
import { Key } from "./Key.tsx";
import { Flourish, Notice, SkeletonPanel, StorageProblem } from "./ui.tsx";
import { isUndoKey, type ReviewReceipt, UndoButton, useUndoReview } from "./ReviewUndo.tsx";

const leftToday = (counts: ReviewQueue["counts"]) => counts.new + counts.learning + counts.review;

const MAX_EDGES = 5;

const MAX_START_EDGES = 3;

export function ReviewStart() {
  const t = useT();
  const headingId = useId();
  const queue = useAtomValue(reviewQueueAtom);
  const refresh = useAtomRefresh(reviewQueueAtom);
  return AsyncResult.matchWithError(queue, {
    onInitial: () => <SkeletonPanel />,
    onError: () => <StorageProblem onRetry={refresh} />,
    onDefect: () => <StorageProblem onRetry={refresh} />,
    onSuccess: ({ value }) => {
      const left = leftToday(value.counts);
      return (
        <section className="review-start" aria-labelledby={headingId}>
          <div className="panel review-start__leaf" data-initial="accent">
            <h2 className="panel__title" id={headingId}>
              {t.review.title}
            </h2>
            {value.next === null ? (
              <NothingDue queue={value} onDue={refresh} />
            ) : (
              <>
                <div>
                  <p className="review-start__count">{t.review.dueToday(left)}</p>
                  <p className="review-start__counts">{t.review.counts(value.counts)}</p>
                </div>
                <Link to="/review" className="button button--primary">
                  {t.review.start}
                </Link>
              </>
            )}
          </div>
          {value.next === null ? null : <Edges count={Math.min(MAX_START_EDGES, left - 1)} />}
        </section>
      );
    },
  });
}

function NothingDue({ queue, onDue }: { readonly queue: ReviewQueue; readonly onDue: () => void }) {
  const t = useT();
  const due = queue.nextLearningDue;
  const askAgainAt = due ?? queue.nextDayStarts;
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a timer, not state: the queue reads again when a learning step comes due or a new day starts, as nothing else would ask for it.
  useEffect(() => {
    const timer = setTimeout(onDue, Math.max(0, askAgainAt - queue.now));
    return () => clearTimeout(timer);
  }, [askAgainAt, queue.now, onDue]);
  return (
    <div>
      <p className="empty empty--lead">{due === null ? t.review.doneTitle : t.review.waitTitle}</p>
      <p className="empty">{due === null ? t.review.doneToday : t.review.nextAt(due)}</p>
    </div>
  );
}

export function ReviewScreen() {
  const t = useT();
  const navigate = useNavigate();
  const queue = useAtomValue(reviewQueueAtom);
  const undo = useUndoReview();
  const stop = () => void navigate({ to: "/recall" });

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a key listener, not state: Esc leaves the Review and Ctrl+Z (⌘Z) undoes the last one, from anywhere on the screen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") stop();
      else if (isUndoKey(event) && undo.canUndo) {
        event.preventDefault();
        void undo.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stop, undo]);

  const value = AsyncResult.isSuccess(queue) ? queue.value : null;
  const left = value === null ? 0 : leftToday(value.counts);

  return (
    <div className="review">
      <header className="review__bar">
        <h1 className="review__title">{t.review.title}</h1>
        <p className="review__progress">
          {value === null || left === 0 ? null : (
            <>
              <strong>{t.review.left(left)}</strong> · {t.review.counts(value.counts)}
            </>
          )}
        </p>
        <div className="review__actions">
          <UndoButton undo={undo} />
          {value !== null && value.next === null ? null : (
            <button type="button" className="button" aria-keyshortcuts="Escape" onClick={stop}>
              {t.review.stop} <Key>{t.review.keys.escape}</Key>
            </button>
          )}
        </div>
      </header>
      <main className="review__desk">
        {undo.failed ? (
          <Notice tone="error">
            <p>{t.review.undoFailed}</p>
          </Notice>
        ) : null}
        <Desk receipt={undo} />
      </main>
    </div>
  );
}

function Desk({ receipt }: { readonly receipt: ReviewReceipt }) {
  const t = useT();
  const queue = useAtomValue(reviewQueueAtom);
  const refresh = useAtomRefresh(reviewQueueAtom);
  return AsyncResult.matchWithError(queue, {
    onInitial: () => (
      <div className="review__stage">
        <div className="review__leaf review__leaf--loading" aria-busy="true">
          <span className="sr-only">{t.common.loading}</span>
        </div>
      </div>
    ),
    onError: () => <StorageProblem onRetry={refresh} />,
    onDefect: () => <StorageProblem onRetry={refresh} />,
    onSuccess: ({ value }) =>
      value.next === null ? (
        <div className="review__done">
          <div className="review__rule" aria-hidden="true">
            <Flourish />
          </div>
          <NothingDue queue={value} onDue={refresh} />
          <Link to="/recall" className="button button--primary">
            {t.review.backToRecall}
          </Link>
        </div>
      ) : (
        <div className="review__stage">
          <Leaf
            key={`${value.next.card.file}:${value.next.reviews}`}
            item={value.next}
            now={value.now}
            edges={Math.min(MAX_EDGES, leftToday(value.counts) - 1)}
            receipt={receipt}
          />
        </div>
      ),
  });
}

const depthStyle = (depth: number): CSSProperties & { readonly "--depth": number } => ({
  "--depth": depth,
});

function Edges({ count }: { readonly count: number }) {
  if (count <= 0) return null;
  return (
    <div className="review__edges" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={`edge-${index + 1}`} className="review__edge" style={depthStyle(index + 1)} />
      ))}
    </div>
  );
}

type Step = "question" | "answer" | "recalled";

type Action = "show" | "recalled" | "back" | Rating;

const EFFORTS = ["hard", "good", "easy"] as const satisfies ReadonlyArray<Rating>;

const KEYS: Record<Step, Readonly<Record<string, Action>>> = {
  question: { " ": "show", Enter: "show" },
  answer: { "1": "again", "2": "recalled" },
  recalled: { "1": "hard", "2": "good", "3": "easy", Backspace: "back" },
};

function useRecordReview(file: ReviewCard["card"]["file"], receipt: ReviewReceipt) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const record = useAtomSet(recordReviewAtom, { mode: "promiseExit" });
  const shownAt = useRef(0);

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a ref, not state: the time to answer counts from when the question is on screen.
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  const rate = async (rating: Rating) => {
    setBusy(true);
    setFailed(false);
    receipt.rating();
    const exit = await record({
      payload: {
        file,
        rating,
        answerMs: Math.max(0, Math.round(Date.now() - shownAt.current)),
      },
      reactivityKeys: RECALL_KEYS.queue,
    });
    receipt.settled(Exit.isFailure(exit) ? null : exit.value);
    if (Exit.isFailure(exit)) {
      setBusy(false);
      setFailed(true);
    }
  };

  return { busy, failed, rate };
}

function useReviewKeys({
  busy,
  step,
  act,
}: {
  readonly busy: boolean;
  readonly step: Step;
  readonly act: (action: Action) => void;
}) {
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a key listener, not state: the keys on the buttons work from anywhere on the screen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (busy || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const onControl =
        event.target instanceof Element && event.target.closest("button, a") !== null;
      if (onControl && (event.key === " " || event.key === "Enter")) return;
      const action = KEYS[step][event.key];
      if (action === undefined) return;
      event.preventDefault();
      act(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, step, act]);
}

interface Rater {
  readonly item: ReviewCard;
  readonly now: number;
  readonly busy: boolean;
  readonly act: (action: Action) => void;
}

function RateButton({
  rating,
  shortcut,
  label,
  rater,
}: {
  readonly rating: Rating;
  readonly shortcut: string;
  readonly label: string;
  readonly rater: Rater;
}) {
  const t = useT();
  return (
    <button
      type="button"
      className="button"
      aria-keyshortcuts={shortcut}
      disabled={rater.busy}
      onClick={() => rater.act(rating)}
    >
      <Key>{shortcut}</Key>
      {label}
      <span className="review__when">{t.review.interval(rater.item.due[rating] - rater.now)}</span>
    </button>
  );
}

function LeafCard({
  item,
  step,
  questionRef,
}: {
  readonly item: ReviewCard;
  readonly step: Step;
  readonly questionRef: RefObject<HTMLHeadingElement | null>;
}) {
  const t = useT();
  const { card } = item;
  const words: ReactNode = (
    <>
      <h2 className="review__question" ref={questionRef} tabIndex={-1}>
        {card.question}
      </h2>
      {step === "question" ? null : (
        <>
          <div className="review__rule" aria-hidden="true">
            <Flourish />
          </div>
          {card.answer === "" ? null : <p className="review__answer">{card.answer}</p>}
        </>
      )}
    </>
  );
  return (
    <article className="review__leaf" data-ai={card.ai}>
      {card.ai ? <AiText scope="card">{words}</AiText> : words}
      <p className="review__from">
        {t.review.states[item.state]} ·{" "}
        {card.from === null ? t.cards.fromNone : `${t.cards.from} ${card.from}`}
      </p>
    </article>
  );
}

function RecallChoices({ step, rater }: { readonly step: Step; readonly rater: Rater }) {
  const t = useT();
  if (step === "answer") {
    return (
      <>
        <RateButton key="again" rating="again" shortcut="1" label={t.review.forgot} rater={rater} />
        <button
          key="recalled"
          type="button"
          className="button button--primary"
          aria-keyshortcuts="2"
          disabled={rater.busy}
          onClick={() => rater.act("recalled")}
        >
          <Key>2</Key>
          {t.review.recalled}
        </button>
      </>
    );
  }
  return (
    <>
      {EFFORTS.map((rating, index) => (
        <RateButton
          key={rating}
          rating={rating}
          shortcut={String(index + 1)}
          label={t.review.efforts[rating]}
          rater={rater}
        />
      ))}
    </>
  );
}

function RecallPrompt({
  step,
  promptId,
  promptRef,
  rater,
}: {
  readonly step: Step;
  readonly promptId: string;
  readonly promptRef: RefObject<HTMLParagraphElement | null>;
  readonly rater: Rater;
}) {
  const t = useT();
  return (
    <div role="group" aria-labelledby={promptId}>
      <p className="review__prompt" id={promptId} ref={promptRef} tabIndex={-1}>
        {step === "answer" ? t.review.didRecall : t.review.howWasIt}
      </p>
      <div className="review__choices">
        <RecallChoices step={step} rater={rater} />
      </div>
      {step === "recalled" ? (
        <button
          type="button"
          className="review__back"
          aria-keyshortcuts="Backspace"
          disabled={rater.busy}
          onClick={() => rater.act("back")}
        >
          <Key>{t.review.keys.backspace}</Key>
          {t.review.back}
        </button>
      ) : null}
    </div>
  );
}

function Leaf({
  item,
  now,
  edges,
  receipt,
}: {
  readonly item: ReviewCard;
  readonly now: number;
  readonly edges: number;
  readonly receipt: ReviewReceipt;
}) {
  const t = useT();
  const { card } = item;
  const [step, setStep] = useState<Step>("question");
  const { busy: recording, failed, rate } = useRecordReview(card.file, receipt);
  const busy = recording || receipt.busy;
  const promptId = useId();
  const questionRef = useRef<HTMLHeadingElement>(null);
  const promptRef = useRef<HTMLParagraphElement>(null);

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- focus, not state: each step's question takes the focus, so a screen reader reads it and no stale button keeps it.
  useEffect(() => {
    (step === "question" ? questionRef : promptRef).current?.focus({ preventScroll: true });
  }, [step]);

  const act = (action: Action) => {
    if (action === "show") setStep("answer");
    else if (action === "recalled") setStep("recalled");
    else if (action === "back") setStep("answer");
    else void rate(action);
  };

  useReviewKeys({ busy, step, act });

  return (
    <>
      <div className={recording ? "review__pile review__pile--leaving" : "review__pile"}>
        <LeafCard item={item} step={step} questionRef={questionRef} />
        <Edges count={edges} />
      </div>
      <div className="review__ask">
        {step === "question" ? (
          <button
            type="button"
            className="button button--primary"
            aria-keyshortcuts="Space"
            onClick={() => act("show")}
          >
            <Key>{t.review.keys.space}</Key>
            {t.review.showAnswer}
          </button>
        ) : (
          <RecallPrompt
            step={step}
            promptId={promptId}
            promptRef={promptRef}
            rater={{ item, now, busy, act }}
          />
        )}
        {failed ? (
          <Notice tone="error">
            <p>{t.review.failed}</p>
          </Notice>
        ) : null}
      </div>
    </>
  );
}
