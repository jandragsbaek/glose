import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";

import { isRewritten, type Segment, type SegmentEdit } from "../graph/noteEdit.ts";
import { type AiScope, parseNoteText } from "../graph/noteText.ts";
import { useT } from "../i18n/I18n.tsx";
import { AiText, NoteText, type WikilinkPart } from "./NoteText.tsx";

export function SegmentRow({
  segment,
  edit,
  sides,
  renderLink,
  autoFocus,
  busy,
  tail,
  field,
  onCaret,
  onEdit,
}: {
  readonly segment: Segment;
  readonly edit: SegmentEdit;
  readonly sides: boolean;
  readonly autoFocus: boolean;
  readonly busy: boolean;
  readonly tail: boolean;
  readonly field: (element: HTMLTextAreaElement | null) => void;
  readonly onCaret: (at: number) => void;
  readonly renderLink: (part: WikilinkPart) => ReactNode;
  readonly onEdit: (change: Partial<SegmentEdit>) => void;
}) {
  const t = useT();
  const yoursId = useId();
  const headingId = useId();
  const caretOf = (event: { readonly currentTarget: HTMLTextAreaElement }) =>
    onCaret(event.currentTarget.selectionStart);

  if (segment.kind === "own") {
    return (
      <div className="rewrite__row">
        {sides ? <div className="rewrite__cell rewrite__cell--ai" /> : null}
        <div className="rewrite__cell">
          <label className={sides && !tail ? "sr-only" : "field__label"} htmlFor={yoursId}>
            {tail ? t.notePage.addLabel : t.rewrite.textLabel}
          </label>
          <textarea
            ref={field}
            id={yoursId}
            className="textarea rewrite__text"
            value={edit.yours}
            placeholder={tail ? t.notePage.addPlaceholder : undefined}
            readOnly={busy}
            onChange={(event) => onEdit({ yours: event.target.value })}
            onSelect={caretOf}
            onFocus={caretOf}
            spellCheck
          />
        </div>
      </div>
    );
  }

  const rewritten = isRewritten(edit);
  const count = Math.max(1, parseNoteText(segment.text).length);
  return (
    <div className="rewrite__row">
      <div className="rewrite__cell rewrite__cell--ai" data-replaced={rewritten || undefined}>
        <AiCorrectable
          busy={busy}
          scope={segment.scope}
          count={count}
          corrected={edit.corrected}
          onCorrect={() => onEdit({ corrected: segment.text })}
          onUndo={() => onEdit({ corrected: null })}
          lead={
            segment.heading === null ? null : (
              <p className="graph__heading" role="heading" aria-level={4}>
                {segment.heading.text}
              </p>
            )
          }
          field={
            <textarea
              className="textarea rewrite__text"
              aria-label={
                segment.scope === "paragraphs"
                  ? t.aiText.paragraphs(count)
                  : t.aiText[segment.scope]
              }
              value={edit.corrected ?? ""}
              readOnly={busy}
              onChange={(event) => onEdit({ corrected: event.target.value })}
              spellCheck
            />
          }
        >
          <NoteText markdown={segment.text} aiText={false} renderLink={renderLink} />
        </AiCorrectable>
      </div>
      <div className="rewrite__cell">
        {segment.scope === "part" ? (
          <>
            <label className="sr-only" htmlFor={headingId}>
              {t.rewrite.headingLabel}
            </label>
            <input
              id={headingId}
              className="write__title rewrite__heading"
              value={edit.yourHeading}
              placeholder={segment.heading?.text ?? t.rewrite.headingPlaceholder}
              readOnly={busy}
              onChange={(event) => onEdit({ yourHeading: event.target.value })}
              spellCheck
            />
          </>
        ) : null}
        <label className="sr-only" htmlFor={yoursId}>
          {t.rewrite.yoursLabel}
        </label>
        <textarea
          ref={field}
          id={yoursId}
          className="textarea rewrite__text"
          value={edit.yours}
          placeholder={t.rewrite.yoursPlaceholder}
          readOnly={busy}
          onChange={(event) => onEdit({ yours: event.target.value })}
          onSelect={caretOf}
          onFocus={caretOf}
          spellCheck
          autoFocus={autoFocus}
        />
        {rewritten ? <Yours /> : null}
      </div>
    </div>
  );
}

export function AiCorrectable({
  scope,
  count = 1,
  corrected,
  onCorrect,
  onUndo,
  busy,
  lead = null,
  field,
  children,
}: {
  readonly scope: AiScope | "title";
  readonly lead?: ReactNode;
  readonly count?: number;
  readonly corrected: string | null;
  readonly onCorrect: () => void;
  readonly onUndo: () => void;
  readonly busy: boolean;
  readonly field: ReactNode;
  readonly children: ReactNode;
}) {
  const t = useT();
  const correcting = corrected !== null;
  return (
    <AiText
      scope={scope}
      count={count}
      {...(correcting ? { note: t.rewrite.stillMarked } : {})}
      action={
        <button
          type="button"
          className="button button--quiet button--small"
          disabled={busy}
          onClick={correcting ? onUndo : onCorrect}
        >
          {correcting ? t.rewrite.undoCorrect : t.rewrite.correct}
        </button>
      }
    >
      {lead}
      {correcting ? field : children}
    </AiText>
  );
}

export function Yours() {
  const t = useT();
  return (
    <p className="rewrite__yours">
      <Check className="rewrite__yours-icon" aria-hidden="true" />
      {t.rewrite.replaces}
    </p>
  );
}
