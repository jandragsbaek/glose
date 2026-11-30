import { useAtomRefresh, useAtomSet } from "@effect/atom-react";
import type { Check, Grade, ScoredCard } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { cardsAtom, clearAiMarkAtom } from "../state/cards.ts";
import { AiText } from "./NoteText.tsx";

const LEAVE_MS = 380;

const motionDone = () =>
  new Promise<void>((done) => {
    setTimeout(done, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : LEAVE_MS);
  });

const failsFirst = (a: Check, b: Check) => {
  if (a.verdict === b.verdict) return 0;
  return a.verdict === "fail" ? -1 : 1;
};

const faultsOf = (card: ScoredCard): ReadonlyArray<Check> =>
  card.score.checks.filter((check) => check.verdict !== "pass").toSorted(failsFirst);

function useRewrote(file: string) {
  const clearAiMark = useAtomSet(clearAiMarkAtom, { mode: "promiseExit" });
  const refresh = useAtomRefresh(cardsAtom);
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const rewrote = async () => {
    setFailed(false);
    setLeaving(true);
    const [exit] = await Promise.all([clearAiMark({ payload: { file } }), motionDone()]);
    if (Exit.isFailure(exit)) {
      setLeaving(false);
      setFailed(true);
    } else {
      refresh();
    }
  };
  return { leaving, failed, rewrote };
}

export function Slips({
  cards,
  total,
  onOpen,
  onMore,
  rewrite = false,
}: {
  readonly cards: ReadonlyArray<ScoredCard>;
  readonly total: number;
  readonly onOpen: (file: string) => void;
  readonly onMore: () => void;
  readonly rewrite?: boolean;
}) {
  const t = useT();
  return (
    <>
      <ul className="tray__slips">
        {cards.map((card) => (
          <li key={card.file} className="tray__slot">
            <Slip card={card} onOpen={onOpen} rewrite={rewrite} />
          </li>
        ))}
      </ul>
      {total > cards.length ? (
        <div className="tray__more">
          <span className="status">{t.recall.shown(cards.length, total)}</span>
          <button type="button" className="button button--small" onClick={onMore}>
            {t.recall.showMore}
          </button>
        </div>
      ) : null}
    </>
  );
}

function Slip({
  card,
  onOpen,
  rewrite,
}: {
  readonly card: ScoredCard;
  readonly onOpen: (file: string) => void;
  readonly rewrite: boolean;
}) {
  const t = useT();
  const { leaving, failed, rewrote } = useRewrote(card.file);
  const faults = faultsOf(card);
  const first = faults[0];

  const words = (
    <>
      <h3 className="slip__question">
        <button
          type="button"
          className="slip__open"
          aria-haspopup="dialog"
          onClick={() => onOpen(card.file)}
        >
          {card.question}
        </button>
      </h3>
      {card.answer === "" ? null : <p className="slip__answer">{card.answer}</p>}
    </>
  );

  return (
    <article className={leaving ? "slip slip--leaving" : "slip"} aria-busy={leaving}>
      {card.ai ? (
        <AiText
          scope="card"
          action={
            rewrite ? (
              <button
                type="button"
                className="link-button slip__action"
                title={t.cards.rewroteHint}
                disabled={leaving}
                onClick={() => void rewrote()}
              >
                {t.cards.rewrote}
              </button>
            ) : undefined
          }
        >
          {words}
        </AiText>
      ) : (
        words
      )}
      {first === undefined ? null : (
        <SlipFault grade={card.score.grade} first={first} more={faults.length - 1} />
      )}
      {failed ? (
        <p className="slip__error" role="alert">
          <CircleAlert className="slip__icon" aria-hidden="true" />
          <span>{t.cards.saveFailed}</span>
        </p>
      ) : null}
    </article>
  );
}

function SlipFault({
  grade,
  first,
  more,
}: {
  readonly grade: Grade;
  readonly first: Check;
  readonly more: number;
}) {
  const t = useT();
  return (
    <p className="slip__fault" data-verdict={first.verdict}>
      <TriangleAlert className="slip__icon" aria-hidden="true" />
      <span>
        {t.score.grades[grade]} · {t.score.checks[first.id].name}
        {more > 0 ? (
          <>
            {" · "}
            <span className="slip__more">{t.recall.moreFaults(more)}</span>
          </>
        ) : null}
      </span>
    </p>
  );
}
