import { useAtomSet } from "@effect/atom-react";
import type { ScoredCard } from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import * as Exit from "effect/Exit";
import { type ReactNode, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { CARD_KEYS, clearAiMarkAtom, deleteCardAtom, updateCardAtom } from "../state/cards.ts";
import { CardChecks } from "./CardChecks.tsx";
import { CardFields } from "./CardFields.tsx";
import { AiText } from "./NoteText.tsx";
import { Notice } from "./ui.tsx";

type Mode = "read" | "edit" | "delete";

type Run = (action: () => Promise<Exit.Exit<unknown, unknown>>) => Promise<void>;

function CardWords({ card }: { readonly card: ScoredCard }) {
  const words: ReactNode = (
    <>
      <p>
        <strong>{card.question}</strong>
      </p>
      {card.answer === "" ? null : <p>{card.answer}</p>}
    </>
  );
  return card.ai ? <AiText scope="card">{words}</AiText> : words;
}

function CardFrom({ from }: { readonly from: ScoredCard["from"] }) {
  const t = useT();
  return (
    <p className="field__hint">
      {from === null ? (
        t.cards.fromNone
      ) : (
        <>
          {t.cards.from}{" "}
          <Link to="/notes/$noteId/cards" params={{ noteId: from }}>
            {from}
          </Link>
        </>
      )}
    </p>
  );
}

function CardButtons({
  ai,
  busy,
  close,
  setMode,
  rewrote,
}: {
  readonly ai: boolean;
  readonly busy: boolean;
  readonly close: ReactNode;
  readonly setMode: (mode: Mode) => void;
  readonly rewrote: () => void;
}) {
  const t = useT();
  return (
    <div className="button-row" style={{ marginTop: 8 }}>
      <button type="button" className="button" onClick={() => setMode("edit")}>
        {t.cards.edit}
      </button>
      {ai ? (
        <button
          type="button"
          className="button"
          title={t.cards.rewroteHint}
          disabled={busy}
          onClick={rewrote}
        >
          {t.cards.rewrote}
        </button>
      ) : null}
      <button type="button" className="button" onClick={() => setMode("delete")}>
        {t.cards.delete}
      </button>
      {close}
    </div>
  );
}

function DeleteCard({
  busy,
  setMode,
  remove,
}: {
  readonly busy: boolean;
  readonly setMode: (mode: Mode) => void;
  readonly remove: () => void;
}) {
  const t = useT();
  return (
    <div role="alertdialog" aria-label={t.cards.deleteConfirm}>
      <p>{t.cards.deleteConfirm}</p>
      <div className="button-row" style={{ marginTop: 8 }}>
        <button type="button" className="button button--primary" disabled={busy} onClick={remove}>
          {t.cards.delete}
        </button>
        <button type="button" className="button" onClick={() => setMode("read")}>
          {t.cards.cancel}
        </button>
      </div>
    </div>
  );
}

function useCardRun() {
  const [mode, setMode] = useState<Mode>("read");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run: Run = async (action) => {
    setBusy(true);
    const exit = await action();
    setBusy(false);
    setFailed(Exit.isFailure(exit));
    if (Exit.isSuccess(exit)) setMode("read");
  };
  return { mode, setMode, busy, failed, run };
}

export function CardItem({
  card,
  showFrom = true,
  close,
}: {
  readonly card: ScoredCard;
  readonly showFrom?: boolean;
  readonly close?: ReactNode;
}) {
  const t = useT();
  const { mode, setMode, busy, failed, run } = useCardRun();
  const update = useAtomSet(updateCardAtom, { mode: "promiseExit" });
  const clearAiMark = useAtomSet(clearAiMarkAtom, { mode: "promiseExit" });
  const remove = useAtomSet(deleteCardAtom, { mode: "promiseExit" });

  return (
    <article className="card" data-ai={card.ai}>
      {mode === "edit" ? (
        <CardFields
          initial={card}
          submitLabel={t.cards.save}
          busy={busy}
          onSubmit={(text) =>
            run(() =>
              update({ payload: { file: card.file, ...text }, reactivityKeys: CARD_KEYS.cards }),
            )
          }
          onCancel={() => setMode("read")}
        />
      ) : (
        <CardWords card={card} />
      )}
      {mode === "edit" ? null : <CardChecks score={card.score} />}
      {showFrom ? <CardFrom from={card.from} /> : null}
      {mode === "read" ? (
        <CardButtons
          ai={card.ai}
          busy={busy}
          close={close}
          setMode={setMode}
          rewrote={() =>
            void run(() =>
              clearAiMark({ payload: { file: card.file }, reactivityKeys: CARD_KEYS.cards }),
            )
          }
        />
      ) : null}
      {mode === "delete" ? (
        <DeleteCard
          busy={busy}
          setMode={setMode}
          remove={() =>
            void run(() =>
              remove({ payload: { file: card.file }, reactivityKeys: CARD_KEYS.cards }),
            )
          }
        />
      ) : null}
      {failed ? (
        <Notice tone="error">
          <p>{t.cards.saveFailed}</p>
        </Notice>
      ) : null}
    </article>
  );
}
