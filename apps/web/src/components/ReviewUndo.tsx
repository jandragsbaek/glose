import { useAtomSet } from "@effect/atom-react";
import type { RecordedReview } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { RECALL_KEYS, undoReviewAtom } from "../state/recall.ts";
import { Key } from "./Key.tsx";
import { isMac } from "./WritingDeskBar.tsx";

export function useUndoReview() {
  const [lastThisVisit, setLastThisVisit] = useState<RecordedReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [ratingPending, setRatingPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const undoReview = useAtomSet(undoReviewAtom, { mode: "promiseExit" });

  const undo = async () => {
    if (lastThisVisit === null || busy || ratingPending) return;
    setBusy(true);
    setFailed(false);
    const exit = await undoReview({ payload: lastThisVisit, reactivityKeys: RECALL_KEYS.queue });
    setBusy(false);
    if (Exit.isFailure(exit)) setFailed(true);
    else setLastThisVisit(null);
  };
  const rating = () => setRatingPending(true);
  const settled = (review: RecordedReview | null) => {
    setRatingPending(false);
    if (review === null) return;
    setLastThisVisit(review);
    setFailed(false);
  };

  return {
    canUndo: lastThisVisit !== null && !ratingPending,
    busy,
    failed,
    undo,
    rating,
    settled,
  };
}

type UndoReview = ReturnType<typeof useUndoReview>;

export type ReviewReceipt = Pick<UndoReview, "busy" | "rating" | "settled">;

export const isUndoKey = (event: KeyboardEvent) =>
  event.key.toLowerCase() === "z" &&
  !event.shiftKey &&
  !event.altKey &&
  (isMac() ? event.metaKey : event.ctrlKey);

export function UndoButton({ undo }: { readonly undo: UndoReview }) {
  const t = useT();
  if (!undo.canUndo) return null;
  return (
    <button
      type="button"
      className="button"
      aria-keyshortcuts={isMac() ? "Meta+Z" : "Control+Z"}
      disabled={undo.busy}
      onClick={() => void undo.undo()}
    >
      {t.review.undo} <Key>{isMac() ? "⌘Z" : "Ctrl+Z"}</Key>
    </button>
  );
}
